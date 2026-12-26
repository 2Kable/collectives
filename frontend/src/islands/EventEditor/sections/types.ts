import type { Editor } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps } from "@/types/eventEditor";

export interface ShellSectionProps {
  editor: Editor;
  props: EventEditorProps;
}
