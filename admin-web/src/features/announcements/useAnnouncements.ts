import { useState, useCallback, useEffect } from "react";
import { latest } from "../../api/snapshot";
import type { Announcement } from "../../types";
import { MOCK_ANNOUNCEMENTS } from "../../data/mockData";
import { createAnnouncement, listAnnouncements, removeAnnouncement, updateAnnouncement } from "./api";

export function useAnnouncements(active: boolean, isDemoMode: boolean) {
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => isDemoMode ? MOCK_ANNOUNCEMENTS : []);
  const [next] = useState(latest);
  const [failed, setFailed] = useState(false);
  const loadAnnouncementsData = useCallback(async () => {
    const current = next();
    setFailed(false);
    try {
      const items = await listAnnouncements();
      if (current()) setAnnouncements(items);
    } catch {
      if (current()) setFailed(true);
    }
  }, [next]);

  useEffect(() => {
    if (active && !isDemoMode) void loadAnnouncementsData();
  }, [active, isDemoMode, loadAnnouncementsData]);

  const handleCreateAnnouncement = async (title: string, category: string, content: string) => {
    if (isDemoMode) {
      const newAnn: Announcement = {
        id: `ann-${Date.now()}`,
        title,
        category,
        content,
        publishedAt: new Date().toISOString(),
      };
      setAnnouncements((prev) => [newAnn, ...prev]);
      return;
    }
    await createAnnouncement(title, category, content);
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
    content: string
  ) => {
    if (isDemoMode) {
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === id ? { ...a, title, category, content } : a))
      );
      return;
    }
    await updateAnnouncement(id, title, category, content);
    void loadAnnouncementsData();
  };

  return { announcements, setAnnouncements, handleCreateAnnouncement, handleUpdateAnnouncement,
    handleDeleteAnnouncement, failed, retry: loadAnnouncementsData };
}
