/** @purpose Read-only reverse lookup from a product permission to its roles. */
import { useId, useState } from "react";

type Props = {
  appLabel: string;
  points: readonly {
    code: string;
    label: string;
    roles: readonly { id: string; label: string }[];
  }[];
  onOpenRole: (id: string) => void;
  t: (key: string) => string;
};

export function PermissionUsage(props: Props) {
  const { appLabel, points, onOpenRole, t } = props;
  const [openCode, setOpenCode] = useState<string | null>(null);
  const baseId = useId();

  const toggle = (code: string) => {
    setOpenCode((current) => (current === code ? null : code));
  };

  return (
    <section
      aria-labelledby={`${baseId}-title`}
      className="rounded-lg border border-border bg-card text-card-foreground shadow-sm"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 id={`${baseId}-title`} className="truncate text-base font-semibold text-foreground">
            {t("权限目录")}
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            {t("应用")} · {appLabel}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {t("只读")}
        </span>
      </header>

      {points.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground" role="status">
          {t("暂无权限点")}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {points.map((point) => {
            const expanded = openCode === point.code;
            const panelId = `${baseId}-panel-${point.code}`;
            return (
              <li key={point.code} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{point.label}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{point.code}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      {t("关联角色")} {point.roles.length}
                    </span>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => toggle(point.code)}
                      className="rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {expanded ? t("收起") : t("展开")}
                    </button>
                  </div>
                </div>

                {expanded ? (
                  <div id={panelId} className="mt-3 rounded-md border border-border bg-muted/50 p-3">
                    {point.roles.length === 0 ? (
                      <p className="text-sm text-muted-foreground" role="status">
                        {t("该权限点暂无关联角色")}
                      </p>
                    ) : (
                      <ul className="flex flex-wrap gap-2">
                        {point.roles.map((role) => (
                          <li key={role.id}>
                            <button
                              type="button"
                              onClick={() => onOpenRole(role.id)}

                              className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {role.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
