import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Job, Language } from "../types";
import { ExampleActions } from "../examples/ExampleActions";
import { ExampleContext } from "../examples/context";
import type { PreparedExample } from "../examples/types";
import { AdmetForm } from "../admet/AdmetForm";
import { ProtacPkForm } from "../protac-pk/ProtacPkForm";
import { PropertyForm } from "../operations/PropertyForm";
import { LibraryScreenForm } from "../chemistry/LibraryScreenForm";
import { StateForm } from "../chemistry/StateForm";
import {
  InputActionScope,
  useInputActionScope,
} from "../guided/InputActionScope";
import "./utility-task.css";
import "./utility-review-workspace.css";
import "./utility-result-presentation.css";
import { TaskPresentationContext } from "../guided/TaskPresentation";
import { UtilityTaskResult } from "./UtilityTaskResult";
import { UtilityDrawingContext } from "./UtilityDrawingContext";
import type { EditorDrawing } from "./useRecognitionDrawing";

const utilities = {
  admet: { capability: "admet.predict", Form: AdmetForm },
  brain: { capability: "admet.brain", Form: AdmetForm },
  pk: { capability: "protac.pk", Form: ProtacPkForm },
  properties: { capability: "properties", Form: PropertyForm },
  screen: { capability: "chemistry.screen", Form: LibraryScreenForm },
  states: { capability: "chemistry.states", Form: StateForm },
} as const;
export type MolecularUtility = keyof typeof utilities;
export const utilityCapability = (id: MolecularUtility) =>
  utilities[id].capability;
export const molecularUtilityCapabilities = Object.values(utilities).map(
  ({ capability }) => capability,
);
type UtilityTaskProps = {
  tool: MolecularUtility;
  language: Language;
  onCreated(job: Job): void;
  jobs?: readonly Job[];
  active?: boolean;
  drawing?: EditorDrawing;
  onDrawingHandled?(id: string): void;
};

/** New tasks replace the whole session, including outstanding template intent. */
export function UtilityTask(props: UtilityTaskProps) {
  const [generation, setGeneration] = useState(0);
  return (
    <InputActionScope key={props.tool + ":" + generation}>
      <UtilityTaskSession
        {...props}
        focusInputOnStart={generation > 0}
        onReset={() => setGeneration((current) => current + 1)}
      />
    </InputActionScope>
  );
}

function UtilityTaskSession({
  tool,
  language,
  onCreated,
  onReset,
  focusInputOnStart,
  drawing,
  onDrawingHandled,
  jobs = [],
  active = true,
}: UtilityTaskProps & { onReset(): void; focusInputOnStart: boolean }) {
  const { capability, Form } = utilities[tool];
  const [example, setExample] = useState<PreparedExample | null>(null);
  const [revision, setRevision] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [accepted, setAccepted] = useState<Job | null>(null);
  const [editing, setEditing] = useState(true);
  const [matched, setMatched] = useState<Job | null>(null);
  const [imageTarget, setImageTarget] = useState<HTMLDivElement | null>(null);
  const [submitTarget, setSubmitTarget] = useState<HTMLDivElement | null>(null);
  const zh = language === "zh";
  const result = editing ? null : accepted;
  const inputActive = active && !previewing && !result;
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const inputWorkspace = useRef<HTMLDivElement>(null);
  const focusNewInput = useRef(focusInputOnStart);
  const focusEditedInput = useRef(false);
  const focusResult = useRef(false);
  useLayoutEffect(() => {
    if (!focusNewInput.current || !inputActive) return;
    const pad =
      imageTarget?.querySelector<HTMLDivElement>(".utility-image-pad");
    if (!pad) return;
    focusNewInput.current = false;
    pad.focus();
  }, [inputActive, imageTarget]);
  useLayoutEffect(() => {
    if (!inputActive || !focusEditedInput.current) return;
    inputWorkspace.current?.focus();
    focusEditedInput.current = false;
  }, [inputActive]);
  useLayoutEffect(() => {
    if (!active || previewing) focusResult.current = false;
    if (!result || !focusResult.current) return;
    resultHeading.current?.focus();
    focusResult.current = false;
  }, [active, previewing, result]);
  const actions = useInputActionScope()!;
  const shownDrawing = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (
      !drawing ||
      !imageTarget ||
      !active ||
      previewing ||
      actions.action ||
      shownDrawing.current === drawing.id
    )
      return;
    if (result) {
      setEditing(true);
      return;
    }
    shownDrawing.current = drawing.id;
    imageTarget
      .querySelector<HTMLDivElement>(
        ".utility-image-pad:has(.utility-drawing-offer)",
      )
      ?.focus();
  }, [drawing, active, previewing, actions.action, imageTarget, result]);
  const finishExample = useRef<(() => void) | null>(null);
  const exampleBusy = useCallback(
    (pending: boolean) => {
      if (pending) finishExample.current ??= actions.begin("example");
      else {
        finishExample.current?.();
        finishExample.current = null;
      }
    },
    [actions.begin],
  );
  function replace(value: PreparedExample | null) {
    setExample(value);
    setRevision((current) => current + 1);
    setAccepted(null);
    setEditing(true);
    setMatched(null);
  }
  function openResult() {
    focusResult.current = active;
    setEditing(false);
  }
  return (
    <section className="molecular-utility">
      <div className="utility-input-page" hidden={previewing || !!result}>
        <section
          className="utility-source-pane"
          aria-label={zh ? "图片输入" : "Image input"}
        >
          <h2>{zh ? "图片输入" : "Image input"}</h2>
          <div ref={setImageTarget} className="utility-image-sources" />
          <div
            ref={inputWorkspace}
            className="utility-task-form"
            tabIndex={-1}
            role="region"
            aria-label={zh ? "任务输入" : "Task inputs"}
          >
            <h2>{zh ? "其他输入与设置" : "Other inputs and settings"}</h2>
            {accepted && (
              <div className="utility-toolbar">
                {matched?.id === accepted.id && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={Boolean(actions.action)}
                    onClick={openResult}
                  >
                    {zh ? "查看本次结果" : "View current results"}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  disabled={actions.action === "submission"}
                  onClick={() => {
                    if (!actions.isLocked("submission")) onReset();
                  }}
                >
                  {zh ? "新建任务" : "New task"}
                </button>
              </div>
            )}
            <fieldset
              className="utility-task-fields"
              disabled={Boolean(actions.action)}
            >
              <legend className="sr-only">
                {language === "zh"
                  ? "任务材料与设置"
                  : "Task inputs and settings"}
              </legend>
              <ExampleContext.Provider
                key={revision}
                value={
                  example?.module.capability_id === capability ? example : null
                }
              >
                <TaskPresentationContext.Provider
                  value={{
                    layout: "single",
                    active: inputActive,
                    imageEntry: "workspace",
                    imageTarget,
                    submitTarget,
                    submitLocked: Boolean(actions.action),
                    onMatchingResult: setMatched,
                  }}
                >
                  <UtilityDrawingContext.Provider
                    value={
                      drawing && onDrawingHandled
                        ? { ...drawing, dismiss: onDrawingHandled }
                        : null
                    }
                  >
                    <Form
                      language={language}
                      {...(tool === "brain" ? { focus: "brain" as const } : {})}
                      onCreated={(job) => {
                        setAccepted(job);
                        openResult();
                        onCreated(job);
                      }}
                    />
                  </UtilityDrawingContext.Provider>
                </TaskPresentationContext.Provider>
              </ExampleContext.Provider>
            </fieldset>
          </div>
        </section>
        <div ref={setSubmitTarget} className="utility-run-controls" />
      </div>
      {accepted && (
        <div className="utility-result-page" hidden={!result || previewing}>
          <UtilityTaskResult
            key={accepted.id}
            accepted={accepted}
            jobs={jobs}
            active={active && !previewing}
            hidden={!result || previewing}
            language={language}
            onCreated={onCreated}
            headingRef={resultHeading}
            onEdit={() => {
              focusEditedInput.current = true;
              setEditing(true);
            }}
            onNewTask={onReset}
          />
        </div>
      )}
      <fieldset
        className="utility-template-controls"
        hidden={!!result}
        disabled={actions.action === "submission"}
      >
        <legend className="sr-only">
          {language === "zh" ? "模板与示例" : "Templates and examples"}
        </legend>
        <ExampleActions
          capability={capability}
          language={language}
          onLoad={replace}
          onClear={() => replace(null)}
          onPreviewChange={setPreviewing}
          active={active && !result}
          onBusyChange={exampleBusy}
        />
      </fieldset>
    </section>
  );
}
