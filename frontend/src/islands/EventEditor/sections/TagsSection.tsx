import { classNames } from "primereact/utils";
import type { ShellSectionProps } from "./types";

export default function TagsSection({ editor, props }: ShellSectionProps) {
  const { tagIds } = editor.state.draft;
  const { tags, maxTags } = props.options;

  const toggle = (id: number) =>
    editor.dispatch({
      type: "patch",
      patch: {
        tagIds: tagIds.includes(id) ? tagIds.filter((other) => other !== id) : [...tagIds, id],
      },
    });

  return (
    <div className="ee-stack">
      <fieldset className="ee-chips" aria-label="Labels">
        {tags.map((tag) => {
          const pressed = tagIds.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              className={classNames("ee-chip", { "is-on": pressed })}
              aria-pressed={pressed}
              disabled={!pressed && tagIds.length >= maxTags}
              onClick={() => toggle(tag.id)}
            >
              <img src={tag.iconUrl} alt="" />
              {tag.name}
            </button>
          );
        })}
      </fieldset>
      <p className="ee-hint">
        {tagIds.length} sur {maxTags} maximum.
      </p>
    </div>
  );
}
