import { useEffect, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import type { User } from "../../types";

/** Фото строки списка: грузится, когда строка видна; без фото и при ошибке — инициалы. */
export function UserAvatar({ user }: { user: User }) {
  const { id, hasAvatar, updatedAt } = user;
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<string>();
  const src = user.avatarUrl ?? loaded;

  useEffect(() => {
    if (!hasAvatar || !ref.current) return;
    const controller = new AbortController();
    let url: string | undefined;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      apiClient.get<Blob>(`/users/${id}/avatar`, { responseType: "blob", signal: controller.signal, silent: true })
        .then(({ data }) => {
          if (controller.signal.aborted) return;
          url = URL.createObjectURL(data);
          setLoaded(url);
        })
        .catch(() => undefined); // остаются инициалы
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      controller.abort();
      setLoaded(undefined);
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, hasAvatar, updatedAt]);

  return (
    <div ref={ref} className="w-8 h-8 shrink-0 rounded-full overflow-hidden bg-red-50 text-primary font-bold flex items-center justify-center text-xs">
      {src
        ? <img src={src} alt="" className="w-full h-full object-cover" onError={() => setLoaded(undefined)} />
        : `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`}
    </div>
  );
}
