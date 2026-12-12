import {
  asRecord,
  readString,
} from "@/lib/cms/pages/settings-helpers";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

export function TextContentSection({ settings }: Props) {
  const record = asRecord(settings);
  const title = readString(record, "title", "", 120);
  const body = readString(record, "body", "", 4000);

  return (
    <section className="fs">
      <div className="container max-w-3xl">
        {title ? <h2 className="fs-title">{title}</h2> : null}
        {body ? (
          <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-slate-700">{body}</p>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Add text content in the section settings.</p>
        )}
      </div>
    </section>
  );
}
