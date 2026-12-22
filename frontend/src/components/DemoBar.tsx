import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Presentation,
  X,
} from "lucide-react";
import { DEMO_STEPS } from "../demo/demoSteps";

interface DemoBarProps {
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onExit: () => void;
}

export function DemoBar({ stepIndex, onStepChange, onExit }: DemoBarProps) {
  const [showGuide, setShowGuide] = useState(true);
  const step = DEMO_STEPS[stepIndex] ?? DEMO_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === DEMO_STEPS.length - 1;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea") {
        return;
      }
      if (event.key === "ArrowRight" && stepIndex < DEMO_STEPS.length - 1) {
        onStepChange(stepIndex + 1);
      } else if (event.key === "ArrowLeft" && stepIndex > 0) {
        onStepChange(stepIndex - 1);
      } else if (event.key === "Escape") {
        onExit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepIndex, onStepChange, onExit]);

  return (
    <section className="demo-bar" aria-label="Guided demo walkthrough">
      <div className="demo-bar-top">
        <div className="demo-bar-title">
          <span className="demo-badge">
            <Presentation size={13} aria-hidden="true" />
            DEMO MODE · STEP {stepIndex + 1} / {DEMO_STEPS.length}
          </span>
          <strong>{step.title}</strong>
        </div>

        <div className="demo-bar-controls">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => setShowGuide((prev) => !prev)}
            aria-expanded={showGuide}
          >
            <HelpCircle size={13} aria-hidden="true" />
            {showGuide ? "Hide explanations" : "Explain charts"}
          </button>

          <div className="demo-nav-group">
            <button
              type="button"
              className="btn-ghost-sm"
              disabled={isFirst}
              onClick={() => onStepChange(stepIndex - 1)}
              aria-label="Previous demo step"
            >
              <ChevronLeft size={14} aria-hidden="true" /> Prev
            </button>
            <button
              type="button"
              className="btn-demo-next"
              onClick={() => (isLast ? onExit() : onStepChange(stepIndex + 1))}
            >
              {isLast ? "Finish tour" : "Next"}
              {!isLast && <ChevronRight size={14} aria-hidden="true" />}
            </button>
          </div>

          <button
            type="button"
            className="demo-exit-btn"
            onClick={onExit}
            aria-label="Exit demo mode"
            title="Exit demo mode (Esc)"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <p className="demo-summary">{step.summary}</p>
      <p className="demo-try-tip">
        <strong>Try:</strong> {step.tryAction}
      </p>

      <div className="demo-progress" role="tablist" aria-label="Demo steps">
        {DEMO_STEPS.map((item, idx) => (
          <button
            key={item.section}
            type="button"
            role="tab"
            aria-selected={idx === stepIndex}
            className={`demo-dot-step ${idx === stepIndex ? "active" : ""} ${
              idx < stepIndex ? "done" : ""
            }`}
            onClick={() => onStepChange(idx)}
            title={`${idx + 1}. ${item.title}`}
          >
            <span className="demo-dot-index mono">{idx + 1}</span>
            <span className="demo-dot-label">{item.title}</span>
          </button>
        ))}
      </div>

      {showGuide && (
        <div className="demo-explain-grid">
          {step.explanations.map((exp) => (
            <div className="demo-explain-card" key={exp.label}>
              <strong>{exp.label}</strong>
              <span>{exp.detail}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
