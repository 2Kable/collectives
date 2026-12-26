import { Notice } from "@/components/ui/Notice";
import DescriptionSection from "@/islands/EventEditor/content/DescriptionSection";
import PricesSection from "@/islands/EventEditor/content/PricesSection";
import QuestionsSection from "@/islands/EventEditor/content/QuestionsSection";
import RestrictionsSection from "@/islands/EventEditor/content/RestrictionsSection";
import WhatsappSection from "@/islands/EventEditor/content/WhatsappSection";
import ActivitySection from "@/islands/EventEditor/sections/ActivitySection";
import DatesSection from "@/islands/EventEditor/sections/DatesSection";
import LeadersSection from "@/islands/EventEditor/sections/LeadersSection";
import PhotoSection from "@/islands/EventEditor/sections/PhotoSection";
import PlacesSection from "@/islands/EventEditor/sections/PlacesSection";
import RegistrationSection from "@/islands/EventEditor/sections/RegistrationSection";
import StatusSection from "@/islands/EventEditor/sections/StatusSection";
import TagsSection from "@/islands/EventEditor/sections/TagsSection";
import TitleSection from "@/islands/EventEditor/sections/TitleSection";
import VisibilitySection from "@/islands/EventEditor/sections/VisibilitySection";
import type { ShellSectionProps } from "@/islands/EventEditor/sections/types";
import type { SectionKey } from "@/types/eventEditor";
import type { ComponentType } from "react";

const SHELL_SECTIONS: Partial<Record<SectionKey, ComponentType<ShellSectionProps>>> = {
  activity: ActivitySection,
  leaders: LeadersSection,
  dates: DatesSection,
  title: TitleSection,
  photo: PhotoSection,
  tags: TagsSection,
  places: PlacesSection,
  registration: RegistrationSection,
  visibility: VisibilitySection,
  status: StatusSection,
};

const CONTENT_SECTIONS = {
  description: DescriptionSection,
  restrictions: RestrictionsSection,
  prices: PricesSection,
  questions: QuestionsSection,
  whatsapp: WhatsappSection,
};

/** What is wrong with a section. */
export function errorMessages(
  { editor }: ShellSectionProps,
  section: SectionKey,
  showMissing: boolean,
): string[] {
  const server = editor.serverErrors.filter((error) => error.section === section);
  // The content sections tell their own errors
  const local =
    section in SHELL_SECTIONS
      ? editor.errors.filter(
          (error) => error.section === section && (showMissing || !error.missing),
        )
      : [];
  return [...new Set([...local, ...server].map((error) => error.message))];
}

export function SectionErrors({ messages }: { messages: string[] }) {
  if (messages.length === 0) {
    return null;
  }
  return (
    <Notice variant="danger" live="alert" icon={<i className="pi pi-exclamation-triangle" />}>
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </Notice>
  );
}

interface SectionEditorProps extends ShellSectionProps {
  section: SectionKey;
  showMissing: boolean;
}

/** The fields of one section, with its errors. */
export function SectionEditor({ section, showMissing, editor, props }: SectionEditorProps) {
  const messages = errorMessages({ editor, props }, section, showMissing);
  const Shell = SHELL_SECTIONS[section];
  const Content = CONTENT_SECTIONS[section as keyof typeof CONTENT_SECTIONS];

  return (
    <div className="ee-stack">
      <SectionErrors messages={messages} />
      {Shell && <Shell editor={editor} props={props} />}
      {Content && (
        <Content
          draft={editor.state.draft}
          onChange={(patch) => editor.dispatch({ type: "patch", patch })}
          props={props}
          showMissing={showMissing}
        />
      )}
    </div>
  );
}
