import { Field } from "@/components/ui/Field";
import { TextInput } from "@/components/ui/TextInput";
import type { ShellSectionProps } from "./types";

/** Length of the title column. */
const MAX_TITLE_LENGTH = 100;

export default function TitleSection({ editor }: ShellSectionProps) {
  const { title } = editor.state.draft;
  return (
    <Field id="ee-title" label="Titre" help={`${title.length} caractères sur ${MAX_TITLE_LENGTH}`}>
      <TextInput
        value={title}
        onChange={(value) => editor.dispatch({ type: "patch", patch: { title: value } })}
        maxLength={MAX_TITLE_LENGTH}
        placeholder="Ex. : Pointe Percée en ski de rando"
      />
    </Field>
  );
}
