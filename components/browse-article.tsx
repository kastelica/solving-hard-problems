import Link from "next/link";
import type { BrowseModel } from "@/lib/directory";
import { IdeaCard } from "./idea-card";

export function BrowseArticle({ model }: { model: BrowseModel }) {
  return (
    <article className="wrap browsePage">
      {model.crumbs.length ? (
        <nav className="browseCrumbs" aria-label="Breadcrumb">
          {model.crumbs.map((crumb, index) => (
            <span key={`${crumb.label}-${index}`} className="browseCrumb">
              {index ? <span className="browseSep" aria-hidden="true">/</span> : null}
              {crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <span aria-current="page">{crumb.label}</span>}
            </span>
          ))}
        </nav>
      ) : null}
      <h1>{model.heading}</h1>
      <p className="browseSummary">{model.summary}</p>
      {model.filter ? (
        <p className="browseFilter">
          Showing <Link href={model.filter.href}>{model.filter.label}</Link>
          {" · "}
          <Link href={model.filter.clearHref}>Clear</Link>
        </p>
      ) : null}
      {model.topics ? (
        <ul className="browseList">
          {model.topics.map((topic) => (
            <li key={topic.href}>
              <Link href={topic.href}>{topic.label}</Link>
              <span className="browseCount">
                {topic.count}
                <span className="sr"> problems</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {model.tree ? <PlaceIndex tree={model.tree} /> : null}
      {model.children?.items.length ? (
        <section>
          <h2>{model.children.title}</h2>
          <ul className="browseList">
            {model.children.items.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
                {item.count ? (
                  <span className="browseCount">
                    {item.count}
                    <span className="sr"> problems</span>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {model.widen ? (
        <p className="browseWiden">
          <Link href={model.widen.href}>{model.widen.label}</Link>
        </p>
      ) : null}
      {model.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <ul className="browseList">
            {section.items.map((item, index) => (
              <li key={`${section.title}-${item.href}-${index}`} className={item.idea ? "browseIdea" : undefined}>
                {item.idea ? (
                  <IdeaCard idea={item.idea} layout="browse" />
                ) : (
                  <>
                    <Link href={item.href}>{item.label}</Link>
                    {item.note ? <span className="browseNote">{item.note}</span> : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}

function PlaceIndex({ tree }: { tree: NonNullable<BrowseModel["tree"]> }) {
  return (
    <div className="browseIndex">
      {tree.global ? (
        <section>
          <h2>
            <Link href={tree.global.place.href}>{tree.global.place.label}</Link>
            <Count count={tree.global.count} />
          </h2>
        </section>
      ) : null}
      {tree.countries.map((country) => (
        <section key={country.place.href}>
          <h2>
            <Link href={country.place.href}>{country.place.label}</Link>
            {country.count ? <Count count={country.count} /> : null}
          </h2>
          {country.states.map((state) => (
            <div key={state.place.href} className="browseState">
              <p>
                <Link href={state.place.href}>{state.place.label}</Link>
                {state.count ? <Count count={state.count} /> : null}
              </p>
              {state.cities.length ? (
                <ul className="browseCities">
                  {state.cities.map((city) => (
                    <li key={city.place.href}>
                      <Link href={city.place.href}>{city.place.label}</Link>
                      <Count count={city.count} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Count({ count }: { count: number }) {
  return (
    <span className="browseCount">
      {count}
      <span className="sr"> problems</span>
    </span>
  );
}
