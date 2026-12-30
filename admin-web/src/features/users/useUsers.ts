import { useState, useEffect, useRef } from "react";
import type { Role, User } from "../../types";
import { MOCK_USERS } from "../../data/mockData";
import { apiClient } from "../../api/client";
import { parsePage } from "./contracts";

export function useUsers(active: boolean, isDemoMode: boolean) {
  const [users, setUsers] = useState<User[]>(() => isDemoMode ? MOCK_USERS : []);
  const [totalUsers, setTotalUsers] = useState<number>(() => isDemoMode ? MOCK_USERS.length : 0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedRole, setSelectedRole] = useState<Role | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState("");
  const [revision, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    if (!active) return;
    if (isDemoMode) return;
    const controller = new AbortController();
    const version = ++last.current;
    setLoading(true);
    setFailed(false);
    setUsers([]);
    const params = { page: currentPage, limit: 15, role: selectedRole, search: searchQuery || undefined };
    apiClient.get("/admin/users", { params, signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted || version !== last.current) return;
      const result = parsePage(data?.status === "success" ? data.data : null);
      setUsers(result.users);
      setTotalUsers(result.total);
      setTotalPages(result.totalPages);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [active, currentPage, selectedRole, searchQuery, revision, isDemoMode]);

  function search(query: string) { setCurrentPage(1); setSearchQuery(query); }
  function filter(role?: Role) { setCurrentPage(1); setSelectedRole(role); }
  const visible = isDemoMode ? users.filter(user =>
    (!selectedRole || user.role === selectedRole) &&
    [user.firstName, user.lastName, user.middleName ?? "", user.email].some(s => s.toLowerCase().includes(searchQuery.toLowerCase()))
  ) : users;
  return {users: visible, setUsers, totalUsers: isDemoMode ? visible.length : totalUsers, setTotalUsers,
    currentPage, totalPages, selectedRole, searchQuery, search, filter, setCurrentPage,
    failed, loading, reload: () => refresh(v => v + 1)};
}
