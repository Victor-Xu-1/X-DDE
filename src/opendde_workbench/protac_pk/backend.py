"""Keep the optional EGFR-PROPK process under the shared on-demand controller."""

import asyncio
import os
from importlib.metadata import Distribution
from pathlib import Path

from .. import local_process
from ..local_scope import ScopeLimits, controller_environment
from .model_lock import VERSIONS, verify_bundle

RUNNER = Path(__file__).with_name("runner.py")


def environment(home: Path):
    source = RUNNER.parents[1]
    return {
        "PATH": "/usr/bin:/bin",
        "PYTHONPATH": os.pathsep.join(str(source / name) for name in ("admet", "chemistry")),
        "PYTHONUNBUFFERED": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONNOUSERSITE": "1",
        "DGL_BACKEND": "pytorch",
        "DGLDEFAULTDIR": str(home),
        "CUDA_VISIBLE_DEVICES": "",
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "XDDE_PROTAC_PK_HOME": str(home),
    }


class ProtacPkBackend:
    def __init__(self, settings):
        self.home = settings.protac_pk_home
        self.limits = ScopeLimits(cpu=1, memory_mib=2048, runtime_seconds=settings.job_timeout)

    def check(self):
        root = self.home
        if root is None or not (root / "venv/bin/python").is_file():
            raise ValueError("Prepare the independent EGFR-PROPK runtime.")
        packages = list((root / "venv/lib").glob("python*/site-packages"))
        versions = {
            item.metadata["Name"].lower(): item.version
            for item in Distribution.discover(path=[str(directory) for directory in packages])
        }
        if any(versions.get(name) != version for name, version in VERSIONS.items()):
            raise ValueError("Prepare the locked EGFR-PROPK Python packages.")
        verify_bundle(root / "weights")
        controller_environment()

    async def readiness(self):
        try:
            await asyncio.to_thread(self.check)
        except (OSError, ValueError, RuntimeError) as error:
            return {
                "ready": False,
                "gpu": False,
                "reason": str(error)
                if not isinstance(error, OSError)
                else "Model files are missing.",
            }
        return {"ready": True, "gpu": False, "reason": None}

    async def start(self, job, directory):
        await asyncio.to_thread(self.check)
        return await local_process.start(
            self.home / "venv/bin/python",
            RUNNER,
            directory,
            environment(self.home),
            limits=self.limits,
        )

    async def stop(self, job_id, directory):
        await local_process.stop(RUNNER, directory)
