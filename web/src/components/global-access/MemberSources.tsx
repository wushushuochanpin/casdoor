/**
 * @purpose Show membership sources for a role or application in the native console.
 * @invariants Preserve each enterprise row and navigate only by the supplied subject.
 */
import {useId} from "react";

type Props = {
  heading: string;
  rows: readonly {subject: string; label: string; scopeLabel: string; direct: boolean; groups: readonly string[]}[];
  onOpenUser: (subject: string) => void;
  t: (key: string) => string;
};

export function MemberSources(props: Props) {
  const titleId = useId();
  return <section aria-labelledby={titleId} className="space-y-3 text-sm text-foreground">
    <h3 id={titleId} className="text-base font-semibold">{props.heading}</h3>
    {!props.rows.length ? <p className="py-4 text-muted-foreground">{props.t("暂无成员")}</p> :
      <div className="overflow-x-auto rounded-md border border-border">
        <table aria-labelledby={titleId} className="w-full text-left text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">{props.t("企业")}</th>
              <th scope="col" className="px-4 py-3 font-medium">{props.t("成员")}</th>
              <th scope="col" className="px-4 py-3 font-medium">{props.t("成员来源")}</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row, index) => <tr key={row.subject + ":" + index}
              className="border-t border-border align-top hover:bg-muted/50">
              <td className="px-4 py-3">{row.scopeLabel}</td>
              <th scope="row" className="px-4 py-3 font-medium">
                <button type="button" className="rounded-sm text-left text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => props.onOpenUser(row.subject)}>
                  {row.label}
                </button>
              </th>
              <td className="space-y-1 px-4 py-3">
                {row.direct && <p>{props.t("直接授权")}</p>}
                {row.groups.length > 0 && <div className="flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground">{props.t("来自组")}</span>
                  <ul className="flex flex-wrap gap-1">
                    {row.groups.map((name, i) => <li key={i} className="rounded bg-muted px-2">{name}</li>)}
                  </ul>
                </div>}
                {!row.direct && !row.groups.length && <span className="text-muted-foreground">{props.t("来源未知")}</span>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}
  </section>;
}
