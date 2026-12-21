import { useEffect, useState } from "react";
import { resolveSection } from "./sections";
import { hasDraft } from "./draft";
import { useLanguage } from "../context/LanguageContext";

export function useSection(requestsOnly: boolean, authenticated: boolean) {
  const { language } = useLanguage();
  const [tab, setTab] = useState(() => resolveSection(location.hash, requestsOnly));
  const active = resolveSection("#" + tab, requestsOnly);

  useEffect(() => {
    if (!authenticated) return;
    function sync() {
      const next = resolveSection(location.hash, requestsOnly);
      if (next !== active && active === "announcements" && hasDraft()
        && !confirm(language === "en" ? "Leave this page? Your draft will be kept until sign out."
          : "Перейти в другой раздел? Черновик сохранится до выхода из аккаунта.")) {
        history.replaceState(null, "", "#" + active);
        return;
      }
      if (location.hash !== "#" + next) history.replaceState(null, "", "#" + next);
      setTab(next);
    }
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [requestsOnly, authenticated, active, language]);

  const navigate = (id: string) => {
    location.hash = resolveSection("#" + id, requestsOnly);
  };
  return [active, navigate] as const;
}
