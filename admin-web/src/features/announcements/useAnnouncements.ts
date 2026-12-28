import { useState, useCallback, useEffect } from "react";
import { latest } from "../../api/snapshot";
import type { Announcement } from "../../types";
import { MOCK_ANNOUNCEMENTS } from "../../data/mockData";
import { createAnnouncement, listAnnouncements, removeAnnouncement, updateAnnouncement, type Translation } from "./api";

import type { Audience } from "./audience";

const fromAudience = ({ roles, classes, expiresOn }: Audience) =>
  ({ audienceRoles: roles, audienceClasses: classes, expiresOn: expiresOn || null, expired: false });

export function useAnnouncements(active: boolean, isDemoMode: boolean) {
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => isDemoMode ? MOCK_ANNOUNCEMENTS : []);
  const [classes, setClasses] = useState<string[]>(() => isDemoMode ? ["10-А", "11-Б"] : []);
  const [next] = useState(latest);
  const [failed, setFailed] = useState(false);
  const loadAnnouncementsData = useCallback(async () => {
    const current = next();
    setFailed(false);
    try {
      const list = await listAnnouncements();
      if (!current()) return;
      setAnnouncements(list.items);
      setClasses(list.classes);
    } catch {
      if (current()) setFailed(true);
    }
  }, [next]);

  useEffect(() => {
    if (active && !isDemoMode) void loadAnnouncementsData();
  }, [active, isDemoMode, loadAnnouncementsData]);

  const handleCreateAnnouncement = async (title: string, category: string, content: string, audience: Audience, english: Translation) => {
    if (isDemoMode) {
      const newAnn: Announcement = {
        id: `ann-${Date.now()}`,
        title,
        category,
        content,
        ...english,
        publishedAt: new Date().toISOString(),
        ...fromAudience(audience),
      };
      setAnnouncements((prev) => [newAnn, ...prev]);
      return;
    }
    await createAnnouncement(title, category, content, audience, english);
    void loadAnnouncementsData();
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (isDemoMode) {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      return;
    }
    await removeAnnouncement(id);
    void loadAnnouncementsData();
  };

  const handleUpdateAnnouncement = async (
    id: string,
    title: string,
    category: string,
    content: string,
    audience: Audience,
    english: Translation
  ) => {
    if (isDemoMode) {
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === id ? { ...a, title, category, content, ...english, ...fromAudience(audience) } : a))
      );
      return;
    }
    await updateAnnouncement(id, title, category, content, audience, english);
    void loadAnnouncementsData();
  };

  return { announcements, classes, setAnnouncements, handleCreateAnnouncement, handleUpdateAnnouncement,
    handleDeleteAnnouncement, failed, retry: loadAnnouncementsData };
}
