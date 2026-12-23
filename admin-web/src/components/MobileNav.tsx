import { sections } from "../app/sections";
import { useLanguage } from "../context/LanguageContext";
import { Icon } from "./ui/Icon";

interface Props {
  currentTab: string;
  onTabChange: (tab: string) => void;
  onMenu: () => void;
}

export function MobileNav({ currentTab, onTabChange, onMenu }: Props) {
  const { t, language } = useLanguage();
  const labels: Record<string, string> = language === "en"
    ? { dashboard: "Home", requests: "Requests", schedule: "Schedule", users: "Users" }
    : { dashboard: "Главная", requests: "Заявки", schedule: "Расписание", users: "Люди" };
  const button = "min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] font-semibold";
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 grid grid-cols-5 text-slate-600">
      {sections.filter(item => item.id in labels).map(item =>
        <button key={item.id} className={button + " aria-current:text-primary"}
          aria-current={currentTab === item.id ? "page" : undefined}
          aria-label={t("nav." + item.id)} onClick={() => onTabChange(item.id)}>
          <Icon name={item.icon} className="text-xl" />
          <span className="max-w-full truncate">{labels[item.id]}</span>
        </button>
      )}
      <button className={button} onClick={onMenu}>
        <Icon name="menu" className="text-xl" />
        {language === "en" ? "More" : "Ещё"}
      </button>
    </nav>
  );
}
