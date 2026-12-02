"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { FINDER, GLOSSARY, GUIDE, type GuideSection } from "@/lib/guide";
import { cx, Empty, PageHeader } from "@/components/ui";

const norm = (s: string) => s.toLowerCase().normalize("NFKD");

/** Marks every match of the search in a piece of guide text. */
function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  for (let at = lower.indexOf(q); at !== -1; at = lower.indexOf(q, at + q.length)) {
    if (at > i) out.push(<Fragment key={`t${i}`}>{text.slice(i, at)}</Fragment>);
    out.push(
      <mark key={`m${at}`} className="rounded-[2px] bg-[color-mix(in_oklab,var(--action)_20%,transparent)] px-0.5 text-ink">
        {text.slice(at, at + q.length)}
      </mark>,
    );
    i = at + q.length;
  }
  if (i < text.length) out.push(<Fragment key={`t${i}`}>{text.slice(i)}</Fragment>);
  return <>{out}</>;
}

function sectionText(s: GuideSection) {
  return norm([s.title, s.lead, ...(s.steps ?? []), ...(s.notes ?? []), ...s.screens.map((x) => x.label)].join(" "));
}

export default function GuidePage() {
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string>("");
  const q = norm(query.trim());

  const finder = useMemo(() => (q ? FINDER.filter((f) => norm(`${f.task} ${f.where}`).includes(q)) : FINDER), [q]);
  const sections = useMemo(() => (q ? GUIDE.filter((s) => sectionText(s).includes(q)) : GUIDE), [q]);
  const glossary = useMemo(() => (q ? GLOSSARY.filter((g) => norm(`${g.term} ${g.meaning}`).includes(q)) : GLOSSARY), [q]);
  const nothing = q && !finder.length && !sections.length && !glossary.length;

  // keep the topic list in step with the section being read: the last section whose heading has
  // passed the top band. A passive read once a frame — nothing on the page moves because of it.
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      let id = sections[0]?.id ?? "";
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= 140) id = s.id;
      }
      setCurrent(id);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [sections]);

  // arriving from a "How this screen works" link (or a topic link): land on the section and mark it briefly,
  // so the eye finds where it arrived. Script, not :target — client navigation does not update :target.
  useEffect(() => {
    let timer = 0;
    const arrive = () => {
      const el = document.getElementById(window.location.hash.slice(1));
      if (!el) return;
      el.scrollIntoView({ block: "start" });
      el.classList.remove("is-arrived");
      void el.offsetWidth;
      el.classList.add("is-arrived");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => el.classList.remove("is-arrived"), 2000);
    };
    requestAnimationFrame(arrive);
    window.addEventListener("hashchange", arrive);
    return () => {
      window.removeEventListener("hashchange", arrive);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <PageHeader title="How to use Paisa" sub="Find what you want to do below, or read a part of the guide. Every screen has a “How this screen works” link that brings you to the right place here." />

      <div className="mb-8 max-w-xl">
        <label htmlFor="guide-search" className="label">
          Search the guide
        </label>
        <div className="field mt-1.5 flex items-center gap-2">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden className="shrink-0 text-muted">
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.2 13.2 3.8 3.8" />
          </svg>
          <input id="guide-search" type="search" className="field-bare" placeholder="Try “salary”, “chit” or “undo”" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-[var(--r-sm)] text-muted hover:text-ink">
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {q && !nothing && (
        <p className="-mt-5 mb-8 text-sm text-muted" role="status">
          Showing {finder.length + sections.length + glossary.length} places that mention “{query.trim()}”.
        </p>
      )}
      {nothing && <Empty title={`Nothing in the guide matches “${query}”`}>Try a shorter word, or browse the topics below once you clear the search.</Empty>}

      {finder.length > 0 && (
        <section aria-labelledby="finder-h" className="mb-12">
          <h2 id="finder-h" className="mb-3 text-xl">
            Where do I…?
          </h2>
          <ul className="card grid divide-line md:grid-cols-2 md:divide-x">
            {[finder.filter((_, i) => i % 2 === 0), finder.filter((_, i) => i % 2 === 1)].map((col, c) => (
              <li key={c} className={cx(c === 1 && "border-t border-line md:border-t-0")}>
                <ul className="divide-y divide-line">
                  {col.map((f) => (
                    <li key={f.task}>
                      <Link href={f.href} className="row-link group flex min-h-14 items-center justify-between gap-4 px-5 py-2.5">
                        <span className="min-w-0">
                          <span className="block text-[15px] text-ink">
                            <Hl text={f.task} q={q} />
                          </span>
                          <span className="block text-sm text-muted">
                            <Hl text={f.where} q={q} />
                          </span>
                        </span>
                        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden className="shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-[3px] group-hover:text-ink" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1.5 6h8.5M6.5 2.5 10 6l-3.5 3.5" />
                        </svg>
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sections.length > 0 && (
        <div className="lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-12">
          <nav aria-label="Guide topics" className="mb-8 lg:mb-0">
            <details className="lg:hidden" open={!!q}>
              <summary className="btn btn--secondary !px-0">All topics</summary>
              <TopicList sections={sections} current={current} />
            </details>
            <div className="sticky top-8 hidden lg:block">
              <p className="label mb-2">Topics</p>
              <TopicList sections={sections} current={current} />
            </div>
          </nav>

          <article className="min-w-0">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className={cx("guide-section", i > 0 && "mt-12 border-t border-line pt-10")}>
                <h2 id={`${s.id}-h`} className="text-2xl">
                  {s.title}
                </h2>
                <p className="mt-3 max-w-[68ch] text-[17px] leading-relaxed text-ink">
                  <Hl text={s.lead} q={q} />
                </p>
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                  {s.screens.map((sc) => (
                    <Link key={sc.href} href={sc.href} className="group inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium">
                      <span className="link">Open {sc.label}</span>
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="transition-transform duration-150 group-hover:translate-x-[3px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1.5 6h8.5M6.5 2.5 10 6l-3.5 3.5" />
                      </svg>
                    </Link>
                  ))}
                </p>
                {s.steps && (
                  <>
                    <h3 className="mt-6 text-base font-medium">Step by step</h3>
                    <ol className="mt-3 max-w-[68ch] space-y-3">
                      {s.steps.map((st, k) => (
                        <li key={k} className="grid grid-cols-[28px_1fr] gap-3 leading-relaxed">
                          <span aria-hidden className="num grid h-7 w-7 place-items-center rounded-[var(--r-sm)] bg-ink text-sm font-medium text-surface">
                            {k + 1}
                          </span>
                          <span className="pt-0.5">
                            <Hl text={st} q={q} />
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
                {s.notes && (
                  <>
                    <h3 className="mt-6 text-base font-medium">Good to know</h3>
                    <ul className="mt-3 max-w-[68ch] space-y-2.5">
                      {s.notes.map((n, k) => (
                        <li key={k} className="grid grid-cols-[16px_1fr] gap-2 leading-relaxed text-ink">
                          <span aria-hidden className="mt-[11px] h-1 w-1 rounded-full bg-muted" />
                          <span>
                            <Hl text={n} q={q} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            ))}
          </article>
        </div>
      )}

      {glossary.length > 0 && (
        <section id="glossary" aria-labelledby="glossary-h" className="mt-16 border-t border-line pt-10">
          <h2 id="glossary-h" className="text-2xl">
            Words used in Paisa
          </h2>
          <p className="mt-2 max-w-[68ch] text-muted">Plain meanings for the terms on the screens.</p>
          <dl className="mt-6 grid gap-x-12 md:grid-cols-2">
            {glossary.map((g) => (
              <div key={g.term} className="border-t border-line py-4">
                <dt className="font-medium">
                  <Hl text={g.term} q={q} />
                </dt>
                <dd className="mt-1 leading-relaxed text-ink/85">
                  <Hl text={g.meaning} q={q} />
                  {g.section && (
                    <>
                      {" "}
                      <a href={`#${g.section}`} className="link text-muted" onClick={() => setQuery("")}>
                        More
                      </a>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}

function TopicList({ sections, current }: { sections: GuideSection[]; current: string }) {
  return (
    <ul className="mt-2 space-y-0.5 lg:mt-0">
      {sections.map((s) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            aria-current={current === s.id ? "location" : undefined}
            className={cx(
              "flex min-h-10 items-center rounded-[var(--r-sm)] px-3 py-2 text-[15px] leading-snug transition-colors duration-150",
              current === s.id ? "bg-[color-mix(in_oklab,var(--ink)_9%,var(--card))] font-medium text-ink" : "text-muted hover:text-ink",
            )}
          >
            {s.title}
          </a>
        </li>
      ))}
      <li>
        <a href="#glossary" className="flex min-h-10 items-center rounded-[var(--r-sm)] px-3 py-2 text-[15px] leading-snug text-muted transition-colors duration-150 hover:text-ink">
          Words used in Paisa
        </a>
      </li>
    </ul>
  );
}
