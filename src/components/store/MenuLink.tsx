import type { ReactNode } from "react";
import type { NavigationNode } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function MenuLink({
  item,
  className,
  children,
  onClick,
}: {
  item: NavigationNode;
  className?: string;
  children?: ReactNode;
  onClick?: () => void;
}) {
  const external = /^https?:\/\//i.test(item.url);
  return (
    <a
      href={item.url}
      onClick={() => {
        onClick?.();
        window.__lovableEvents?.track?.("project.menu_link_clicked", {
          menu_item_id: item.id,
          menu_location: item.menu_location,
          destination_type: external ? "external" : "internal",
        });
      }}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className={cn("inline-flex items-center gap-2", className)}
    >
      {children ?? item.title}
      {item.badge_text && (
        <span className="rounded-sm bg-sale px-1.5 py-0.5 text-[9px] font-semibold uppercase leading-none text-sale-foreground">
          {item.badge_text}
        </span>
      )}
    </a>
  );
}
