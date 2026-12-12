import { getSectionTemplate } from "@/lib/cms/pages/templates/registry";
import type { CmsPageSection, PageRenderContext } from "@/types/cms-pages";

type Props = {
  sections: CmsPageSection[];
  context: PageRenderContext;
};

export function PageSectionsRenderer({ sections, context }: Props) {
  return (
    <>
      {sections.map((section) => {
        if (!section.enabled) return null;
        const template = getSectionTemplate(section.templateKey);
        if (!template) return null;
        const Component = template.Component;
        const selected = context.selectedSectionId === section.id;
        return (
          <div
            key={section.id}
            data-section-id={section.id}
            data-template-key={section.templateKey}
            className={selected ? "cms-page-section is-selected" : "cms-page-section"}
          >
            <Component settings={section.settings} context={context} />
          </div>
        );
      })}
    </>
  );
}
