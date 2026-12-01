import { useState } from "react";
import { PlainBlockForm, type BlockFormProps } from "./BlockForm";
import { blockTypes } from "./blocks";
import {
  object,
  str,
  request,
  ApiError,
  problem,
  type RecordData,
} from "../../shared/api/client";
import { Block } from "./Preview";
import { gestures } from "./button-gestures";
export function ButtonForm(props: BlockFormProps) {
  const { initial, checkLatest, onLoaded } = props,
    existing = !!initial.id;
  const [label, setLabel] = useState(str(object(initial.media_metadata).label)),
    [gesture, setGesture] = useState(
      str(object(initial.media_metadata).gesture) || "tap",
    );
  const [saved, setSaved] = useState({ label, gesture });
  const [active, setActive] = useState(false);
  const metadataDirty = label !== saved.label || gesture !== saved.gesture;
  const reveal = object(initial.reveal_block);
  async function latest() {
    return (await checkLatest())
      .map((r) => object(r.reveal_block))
      .filter((r) => r.id);
  }
  async function load(updated: RecordData) {
    onLoaded({ ...initial, reveal_block: updated });
  }
  if (existing && !reveal.id)
    return (
      <p role="alert">
        The revealed block is missing. Reload the course before editing this
        button.
      </p>
    );
  return (
    <section className="button-editor">
      {!existing && props.onExitButton && (
        <label className="field">
          Block type
          <select
            aria-label="Block type"
            value="button"
            disabled={active}
            onChange={(e) => props.onExitButton?.(e.target.value)}
          >
            <option value="button">button</option>
            {blockTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
      )}
      <h3>Button block</h3>
      <div className="form-grid">
        <label>
          Button label *
          <input
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label>
          Gesture
          <select
            aria-label="Button gesture"
            value={gesture}
            onChange={(e) => setGesture(e.target.value)}
          >
            {gestures.map((g) => (
              <option key={g} value={g}>
                {g.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        {existing
          ? "The revealed content type is fixed. To change its type, delete this button from the outline and create a new one. Deleting the button also deletes its revealed content."
          : "Choose the content this button will reveal below. Save creates the button and revealed content together."}
      </p>
      {existing && reveal.content_type === "audio" && <Block data={initial} />}
      <h3>Revealed content</h3>
      <PlainBlockForm
        onActivity={setActive}
        buttonPreview={{ label, gesture }}
        initial={
          existing
            ? { ...reveal, is_published: initial.is_published }
            : { content_type: "text" }
        }
        lockType={existing}
        externalDirty={metadataDirty || !existing}
        onDirty={props.onDirty}
        checkLatest={latest}
        onLoaded={(updated) => void load(updated)}
        submit={async (values) => {
          if (!label.trim() || Array.from(label).length > 80)
            throw new ApiError("Enter a button label of 1–80 characters.");
          const metadata = { label: label.trim(), gesture };
          if (!existing) {
            const { is_published, ...content } = values;
            try {
              await props.submit({
                content_type: "button",
                media_metadata: metadata,
                reveal: content,
                is_published,
              });
            } catch (error) {
              const issue = problem(error);
              issue.message +=
                " " + Object.values(issue.fields).flat().join(" ");
              issue.fields = Object.fromEntries(
                Object.entries(issue.fields).map(([key, value]) => [
                  key.startsWith("reveal.") ? key.slice(7) : key,
                  value,
                ]),
              );
              throw issue;
            }
          } else {
            await request(
              `tutor/content/mini-lesson-blocks/${encodeURIComponent(str(initial.id))}`,
              "PUT",
              { media_metadata: metadata, is_published: values.is_published },
            );
            await request(
              `tutor/content/mini-lesson-blocks/${encodeURIComponent(str(reveal.id))}`,
              "PUT",
              values,
            );
            const all = await checkLatest();
            const fresh = all.find((r) => str(r.id) === str(initial.id));
            if (fresh) onLoaded(fresh);
          }
          setSaved({ label, gesture });
        }}
      />
    </section>
  );
}
