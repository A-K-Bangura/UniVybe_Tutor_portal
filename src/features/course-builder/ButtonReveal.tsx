import { useEffect, useRef, useState, useId } from "react";
import { object, str, type RecordData } from "../../shared/api/client";
import { Modal } from "../../shared/ui/primitives";
import { Block } from "./Preview";
import { gestureTiming } from "./button-gestures";
export function ButtonReveal({ data }: { data: RecordData }) {
  const [open, setOpen] = useState(false),
    [progress, setProgress] = useState(0),
    [hint, setHint] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined),
    lastTap = useRef(0),
    active = useRef(false),
    trigger = useRef<HTMLButtonElement>(null),
    track = useRef<HTMLDivElement>(null);
  const help = useId();
  const metadata = object(data.media_metadata),
    label = str(metadata.label) || "Reveal content",
    gesture = str(metadata.gesture) || "tap";
  const cancel = () => {
    clearInterval(timer.current);
    active.current = false;
    setProgress(0);
  };
  useEffect(() => () => clearInterval(timer.current), []);
  function reveal() {
    clearInterval(timer.current);
    active.current = false;
    setProgress(0);
    lastTap.current = 0;
    setOpen(true);
  }
  function tap() {
    if (gesture === "tap") reveal();
    else if (gesture === "double_tap") {
      const now = performance.now();
      if (lastTap.current && now - lastTap.current <= gestureTiming.doubleTapMs)
        reveal();
      else {
        lastTap.current = now;
        setHint("Tap again to reveal.");
      }
    }
  }
  return (
    <section className="button-reveal">
      <p id={help}>
        {gesture === "hold"
          ? "Hold for one second to reveal."
          : gesture === "double_tap"
            ? "Double tap to reveal."
            : gesture === "slide"
              ? "Slide the handle to reveal."
              : "Tap to reveal."}
      </p>
      <button
        ref={trigger}
        type="button"
        className="primary"
        aria-describedby={help}
        aria-haspopup="dialog"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            reveal();
          }
        }}
        onClick={(e) => {
          if (e.detail === 0) reveal();
          else tap();
        }}
        onPointerDown={(e) => {
          if (gesture !== "hold" || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          active.current = true;
          const start = performance.now();
          timer.current = setInterval(() => {
            if (!active.current) return;
            const p = Math.min(
              100,
              ((performance.now() - start) / gestureTiming.holdMs) * 100,
            );
            setProgress(p);
            if (p >= 100) reveal();
          }, 20);
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        {label}
      </button>
      {gesture === "hold" && (
        <progress aria-label="Hold progress" max={100} value={progress} />
      )}
      {gesture === "slide" && (
        <div ref={track} className="reveal-track">
          <button
            type="button"
            aria-label={`Slide to ${label}`}
            className="reveal-handle"
            style={{ left: `${progress * 0.8}%` }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                reveal();
              }
            }}
            onClick={(e) => {
              if (e.detail === 0) reveal();
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              active.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!active.current || !track.current) return;
              const box = track.current.getBoundingClientRect();
              const p = Math.max(
                0,
                Math.min(
                  100,
                  ((e.clientX - box.left - 24) / Math.max(1, box.width - 48)) *
                    100,
                ),
              );
              setProgress(p);
              if (p >= gestureTiming.slideThreshold) reveal();
            }}
            onPointerUp={cancel}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
          >
            →
          </button>
        </div>
      )}
      {gesture !== "tap" && (
        <button type="button" onClick={reveal}>
          Open revealed content
        </button>
      )}
      <span role="status">{hint}</span>
      <Modal
        title={label}
        open={open}
        onClose={() => {
          setOpen(false);
          setHint("");
          requestAnimationFrame(() => trigger.current?.focus());
        }}
      >
        {open &&
          (object(data.reveal_block).content_type === "button" ? (
            <p>Nested buttons are not supported.</p>
          ) : (
            <Block data={object(data.reveal_block)} />
          ))}
      </Modal>
    </section>
  );
}
