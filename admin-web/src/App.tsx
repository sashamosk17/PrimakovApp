import { useState, useEffect, useCallback } from "react";
import { apiClient } from "./api/client";
import { canSignIn, isRequestsOnly, requestsListPath, requestUpdateCall } from "./access";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { DashboardView } from "./pages/DashboardView";
import { UsersView } from "./pages/UsersView";
import { RequestsView } from "./pages/RequestsView";
import { RatingsView } from "./pages/RatingsView";
import { AnnouncementsView } from "./pages/AnnouncementsView";
import { StoriesView } from "./pages/StoriesView";
import { HousesView } from "./pages/HousesView";
import { BoardingView } from "./pages/BoardingView";
import { ScheduleView } from "./pages/ScheduleView";
import { CanteenView } from "./pages/CanteenView";
import { AuditLogView } from "./pages/AuditLogView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AddUserModal } from "./components/AddUserModal";
import { ImportCsvModal } from "./components/ImportCsvModal";
import { TemporaryPasswordModal } from "./components/TemporaryPasswordModal";
import { ForcedPasswordChange } from "./components/ForcedPasswordChange";
import type { IssuedCredential, ImportFailure } from "./components/TemporaryPasswordModal";
import { ImportMeshGradesModal } from "./components/ImportMeshGradesModal";
import { LoginModal } from "./components/LoginModal";
import {
  MOCK_METRICS,
  MOCK_WEEKLY_ACTIVITY,
  MOCK_USERS,
  MOCK_REQUESTS,
  MOCK_RATINGS,
  MOCK_ANNOUNCEMENTS,
  MOCK_SUBJECTS,
  MOCK_SCHEDULES,
  MOCK_STORIES,
  MOCK_HOUSES_STANDINGS,
  MOCK_HOUSE_TRANSACTIONS,
  MOCK_BOARDING_ROSTER,
  MOCK_LEAVE_REQUESTS,
  MOCK_AUDIT_LOGS,
} from "./data/mockData";
import type {
  User,
  DashboardMetrics,
  ActivityPoint,
  ServiceRequest,
  TeacherRating,
  Announcement,
  Subject,
  Schedule,
  TeacherAssignment,
  Role,
  Story,
  HouseStanding,
  HouseTransaction,
  BoardingRosterItem,
  WeekendLeaveRequest,
  AuditLogEntry,
} from "./types";

const EMPTY_METRICS: DashboardMetrics = {
  totalStudents: 0,
  totalTeachers: 0,
  totalAdmins: 0,
  activeRequests: 0,
  csiIndex: 0,
  attendanceRate: 0,
  dauCount: 0,
  dauPercentage: 0,
  slaComplianceRate: 0,
  urgentRequestsCount: 0,
  meshSyncStatus: "SYNCED",
  meshLastSyncTime: "—",
  apiLatencyMs: 0,
  systemUptime: "100%",
  canteenOrdersToday: 0,
  scheduleCoverageRate: 0,
  boardingPresentRate: 0,
};

export function App() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem("primakov_admin_token")
  );
  const [currentUser, setCurrentUser] = useState<any>(
    JSON.parse(localStorage.getItem("primakov_admin_user") || "null")
  );
  const [isDemoMode, setIsDemoMode] = useState<boolean>(
    () => localStorage.getItem("primakov_demo_mode") === "true"
  );
  const [serverUnavailableWarning, setServerUnavailableWarning] = useState<string | null>(null);

  const [currentTab, setCurrentTab] = useState<string>("dashboard");
  const role: string | undefined = currentUser?.role;
  const requestsOnly = isRequestsOnly(role);
  // STAFF остаётся на заявках, какой бы раздел ни был открыт до него
  const activeTab = requestsOnly ? "requests" : currentTab;
  const [searchQuery, setSearchQuery] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Dashboard Data (loaded from real backend)
  const [metrics, setMetrics] = useState<DashboardMetrics>(() => isDemoMode ? MOCK_METRICS : EMPTY_METRICS);
  const [weeklyActivity, setWeeklyActivity] = useState<ActivityPoint[]>(() => isDemoMode ? MOCK_WEEKLY_ACTIVITY : []);
  const [recentRequests, setRecentRequests] = useState<ServiceRequest[]>(() => isDemoMode ? MOCK_REQUESTS : []);
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => isDemoMode ? MOCK_ANNOUNCEMENTS : []);

  // Users Data
  const [users, setUsers] = useState<User[]>(() => isDemoMode ? MOCK_USERS : []);
  const [totalUsers, setTotalUsers] = useState<number>(() => isDemoMode ? MOCK_USERS.length : 0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedRole, setSelectedRole] = useState<Role | undefined>(undefined);

  // Requests Data
  const [allRequests, setAllRequests] = useState<ServiceRequest[]>(() => isDemoMode ? MOCK_REQUESTS : []);

  // Ratings Data
  const [ratings, setRatings] = useState<TeacherRating[]>(() => isDemoMode ? MOCK_RATINGS : []);

  // Schedules & Subjects Data
  const [schedules, setSchedules] = useState<Schedule[]>(() => isDemoMode ? (MOCK_SCHEDULES as Schedule[]) : []);
  const [subjects, setSubjects] = useState<Subject[]>(() => isDemoMode ? (MOCK_SUBJECTS as Subject[]) : []);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [scheduleTeachers, setScheduleTeachers] = useState<User[]>([]);
  const [allGymnasiumUsers, setAllGymnasiumUsers] = useState<User[]>([]);

  // Stories Data
  const [stories, setStories] = useState<Story[]>(() => isDemoMode ? MOCK_STORIES : []);

  // House Cup Data
  const [houseStandings, setHouseStandings] = useState<HouseStanding[]>(() => isDemoMode ? MOCK_HOUSES_STANDINGS : []);
  const [houseTransactions, setHouseTransactions] = useState<HouseTransaction[]>(() => isDemoMode ? MOCK_HOUSE_TRANSACTIONS : []);

  // Boarding Life Data
  const [boardingRoster, setBoardingRoster] = useState<BoardingRosterItem[]>(() => isDemoMode ? MOCK_BOARDING_ROSTER : []);
  const [boardingLeaves, setBoardingLeaves] = useState<WeekendLeaveRequest[]>(() => isDemoMode ? MOCK_LEAVE_REQUESTS : []);

  // Audit Logs Data
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => isDemoMode ? MOCK_AUDIT_LOGS : []);
  const [isAuditLoading, setIsAuditLoading] = useState(false);

  // Modals
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  // Временные пароли от сервера (ACC-01) — показываются один раз
  const [issuedCredentials, setIssuedCredentials] = useState<{ credentials: IssuedCredential[]; failures: ImportFailure[] } | null>(null);
  const [isImportMeshGradesOpen, setIsImportMeshGradesOpen] = useState(false);

  // Вход по временному паролю: до смены пароля панель не открывается (ACC-01)
  const [pendingPasswordChange, setPendingPasswordChange] = useState<{ currentPassword: string; loginToken: string; user: any } | null>(null);

  const completeLogin = (tokenVal: string, user: any) => {
    localStorage.setItem("primakov_admin_token", tokenVal);
    localStorage.setItem("primakov_admin_user", JSON.stringify(user));
    localStorage.removeItem("primakov_demo_mode");
    setIsDemoMode(false);
    setServerUnavailableWarning(null);
    setToken(tokenVal);
    setCurrentUser(user);
  };

  // Login handler
  const handleLogin = async (email: string, pass: string) => {
    const res = await apiClient.post("/auth/login", { email, password: pass });
    const user = res.data.data.user;
    if (!canSignIn(user.role)) {
      throw new Error("Доступ разрешен только для администраторов и сотрудников");
    }
    const tokenVal = res.data.data.token;
    if (user.mustChangePassword) {
      setPendingPasswordChange({ currentPassword: pass, loginToken: tokenVal, user });
      return;
    }
    completeLogin(tokenVal, user);
  };

  const handleDemoLogin = () => {
    const demoUser = MOCK_USERS[0];
    const demoToken = "demo-admin-token";
    localStorage.setItem("primakov_admin_token", demoToken);
    localStorage.setItem("primakov_admin_user", JSON.stringify(demoUser));
    localStorage.setItem("primakov_demo_mode", "true");
    setIsDemoMode(true);
    setServerUnavailableWarning(null);
    setToken(demoToken);
    setCurrentUser(demoUser);
    setMetrics(MOCK_METRICS);
    setWeeklyActivity(MOCK_WEEKLY_ACTIVITY);
    setRecentRequests(MOCK_REQUESTS);
    setAnnouncements(MOCK_ANNOUNCEMENTS);
    setUsers(MOCK_USERS);
    setTotalUsers(MOCK_USERS.length);
    setAllRequests(MOCK_REQUESTS);
    setRatings(MOCK_RATINGS);
  };

  const handleLogout = () => {
    localStorage.removeItem("primakov_admin_token");
    localStorage.removeItem("primakov_admin_user");
    localStorage.removeItem("primakov_demo_mode");
    setIsDemoMode(false);
    setServerUnavailableWarning(null);
    setToken(null);
    setCurrentUser(null);
    // Следующий в этой вкладке (например, STAFF) не должен видеть чужой список заявок (BE-76)
    setAllRequests([]);
  };

  // Fetch Dashboard Stats
  const loadDashboardData = useCallback(async () => {
    if (isDemoMode) {
      setMetrics(MOCK_METRICS);
      setWeeklyActivity(MOCK_WEEKLY_ACTIVITY);
      setRecentRequests(MOCK_REQUESTS);
      setAnnouncements(MOCK_ANNOUNCEMENTS);
      return;
    }
    try {
      const res = await apiClient.get("/admin/dashboard");
      if (res.data.status === "success") {
        setMetrics(res.data.data.metrics);
        setWeeklyActivity(res.data.data.weeklyActivity || []);
        setRecentRequests(res.data.data.recentRequests || []);
        setAnnouncements(res.data.data.recentAnnouncements || []);
        setServerUnavailableWarning(null);
      }
    } catch (err: any) {
      console.warn("Failed to load dashboard stats from API", err);
      if (isDemoMode) {
        setMetrics(MOCK_METRICS);
        setWeeklyActivity(MOCK_WEEKLY_ACTIVITY);
        setRecentRequests(MOCK_REQUESTS);
        setAnnouncements(MOCK_ANNOUNCEMENTS);
      }
      if (err?.response?.status === 404) {
        setServerUnavailableWarning(
          "Сервер ответил 404: маршруты админ-панели еще не задеплоены на удаленном сервере. Включите демо-режим для предпросмотра."
        );
      }
    }
  }, [isDemoMode]);

  // Fetch Users
  const loadUsersData = useCallback(
    async (page = 1, role?: Role, search?: string) => {
      if (isDemoMode) {
        let filtered = [...MOCK_USERS];
        if (role) filtered = filtered.filter((u) => u.role === role);
        if (search) {
          const s = search.toLowerCase();
          filtered = filtered.filter(
            (u) =>
              u.firstName.toLowerCase().includes(s) ||
              u.lastName.toLowerCase().includes(s) ||
              u.email.toLowerCase().includes(s)
          );
        }
        setUsers(filtered);
        setTotalUsers(filtered.length);
        setCurrentPage(page);
        setTotalPages(1);
        return;
      }
      try {
        const params: any = { page, limit: 15 };
        if (role) params.role = role;
        if (search) params.search = search;

        const res = await apiClient.get("/admin/users", { params });
        if (res.data.status === "success") {
          setUsers(res.data.data.users);
          setTotalUsers(res.data.data.total);
          setCurrentPage(res.data.data.page);
          setTotalPages(res.data.data.totalPages);
        }
      } catch (err: any) {
        console.warn("Failed to load users from API", err);
      }
    },
    [isDemoMode]
  );

  // Fetch Requests
  const loadRequestsData = useCallback(async () => {
    if (isDemoMode) {
      setAllRequests(MOCK_REQUESTS);
      return;
    }
    try {
      const res = await apiClient.get(requestsListPath(role));
      if (res.data.status === "success") {
        setAllRequests(res.data.data);
      }
    } catch (err) {
      console.warn("Failed to load requests from API", err);
    }
  }, [isDemoMode, role]);

  // Fetch Ratings
  const loadRatingsData = useCallback(async () => {
    if (isDemoMode) {
      setRatings(MOCK_RATINGS);
      return;
    }
    try {
      const res = await apiClient.get("/admin/ratings");
      if (res.data.status === "success") {
        setRatings(res.data.data);
      }
    } catch (err) {
      console.warn("Failed to load ratings from API", err);
    }
  }, [isDemoMode]);

  const loadScheduleData = useCallback(async () => {
    if (isDemoMode) {
      setSchedules(MOCK_SCHEDULES as Schedule[]);
      setSubjects(MOCK_SUBJECTS as Subject[]);
      setScheduleTeachers(MOCK_USERS.filter((u) => u.role === "TEACHER"));
      setAllGymnasiumUsers(MOCK_USERS);
      return;
    }
    try {
      const [schedRes, subjRes, assignRes, teachersRes, allUsersRes] = await Promise.allSettled([
        apiClient.get("/admin/schedules"),
        apiClient.get("/admin/subjects"),
        apiClient.get("/admin/teacher-assignments"),
        apiClient.get("/admin/users", { params: { role: "TEACHER", limit: 100 } }),
        apiClient.get("/admin/users", { params: { limit: 500 } }),
      ]);
      if (schedRes.status === "fulfilled" && schedRes.value.data.data) {
        setSchedules(schedRes.value.data.data);
      }
      if (subjRes.status === "fulfilled" && subjRes.value.data.data) {
        setSubjects(subjRes.value.data.data);
      }
      if (assignRes.status === "fulfilled" && assignRes.value.data.data) {
        setAssignments(assignRes.value.data.data);
      }
      if (teachersRes.status === "fulfilled" && teachersRes.value.data.data?.users) {
        setScheduleTeachers(teachersRes.value.data.data.users);
      }
      if (allUsersRes.status === "fulfilled" && allUsersRes.value.data.data?.users) {
        setAllGymnasiumUsers(allUsersRes.value.data.data.users);
      }
    } catch (err) {
      console.warn("Failed to load schedule data from API", err);
    }
  }, [isDemoMode]);

  // Fetch Stories
  const loadStoriesData = useCallback(async () => {
    if (isDemoMode) {
      setStories(MOCK_STORIES);
      return;
    }
    try {
      const res = await apiClient.get("/stories");
      if (res.data.status === "success" && Array.isArray(res.data.data)) {
        setStories(res.data.data);
      }
    } catch (err) {
      console.warn("Failed to load stories from API", err);
    }
  }, [isDemoMode]);

  // Fetch Houses Data
  const loadHousesData = useCallback(async () => {
    if (isDemoMode) {
      setHouseStandings(MOCK_HOUSES_STANDINGS);
      setHouseTransactions(MOCK_HOUSE_TRANSACTIONS);
      return;
    }
    try {
      const res = await apiClient.get("/houses/standings");
      if (res.data.status === "success" && res.data.data) {
        setHouseStandings(res.data.data.standings || []);
        setHouseTransactions(res.data.data.recentTransactions || []);
      }
    } catch (err) {
      console.warn("Failed to load houses from API", err);
    }
  }, [isDemoMode]);

  // Fetch Boarding Data
  const loadBoardingData = useCallback(async () => {
    if (isDemoMode) {
      setBoardingRoster(MOCK_BOARDING_ROSTER);
      setBoardingLeaves(MOCK_LEAVE_REQUESTS);
      return;
    }
    try {
      const [rosterRes, leavesRes] = await Promise.allSettled([
        apiClient.get("/boarding/admin/roster"),
        apiClient.get("/boarding/admin/leave-requests"),
      ]);
      if (rosterRes.status === "fulfilled" && rosterRes.value.data.data) {
        setBoardingRoster(rosterRes.value.data.data);
      }
      if (leavesRes.status === "fulfilled" && leavesRes.value.data.data) {
        setBoardingLeaves(leavesRes.value.data.data);
      }
    } catch (err) {
      console.warn("Failed to load boarding data from API", err);
    }
  }, [isDemoMode]);

  // Fetch Announcements Data
  const loadAnnouncementsData = useCallback(async () => {
    if (isDemoMode) {
      setAnnouncements(MOCK_ANNOUNCEMENTS);
      return;
    }
    try {
      const res = await apiClient.get("/announcements");
      if (res.data.status === "success" && Array.isArray(res.data.data)) {
        setAnnouncements(res.data.data);
      }
    } catch (err) {
      console.warn("Failed to load announcements from API", err);
    }
  }, [isDemoMode]);

  // Fetch Audit Logs Data
  const loadAuditLogsData = useCallback(async () => {
    if (isDemoMode) {
      setAuditLogs(MOCK_AUDIT_LOGS);
      return;
    }
    setIsAuditLoading(true);
    try {
      const res = await apiClient.get("/admin/audit-logs", { params: { limit: 100 } });
      if (res.data.status === "success" && res.data.data?.logs) {
        setAuditLogs(res.data.data.logs);
      }
    } catch (err) {
      console.warn("Failed to load audit logs from API", err);
    } finally {
      setIsAuditLoading(false);
    }
  }, [isDemoMode]);

  // Initial load when token is present
  useEffect(() => {
    if (token && requestsOnly) {
      loadRequestsData();
    } else if (token) {
      loadDashboardData();
      loadUsersData(1, selectedRole);
      loadRequestsData();
      loadRatingsData();
      loadScheduleData();
      loadStoriesData();
      loadAnnouncementsData();
      loadHousesData();
      loadBoardingData();
      loadAuditLogsData();
    }
  }, [
    token,
    requestsOnly,
    loadDashboardData,
    loadUsersData,
    loadRequestsData,
    loadRatingsData,
    loadScheduleData,
    loadStoriesData,
    loadAnnouncementsData,
    loadHousesData,
    loadBoardingData,
    loadAuditLogsData,
    selectedRole,
  ]);

  // Actions
  const handleAddUser = async (data: any) => {
    if (isDemoMode || serverUnavailableWarning) {
      const newUser: User = {
        id: `usr-${Date.now()}`,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        role: data.role,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setUsers((prev) => [newUser, ...prev]);
      setTotalUsers((prev) => prev + 1);
      return;
    }
    const res = await apiClient.post("/admin/users", data);
    const created = res.data.data;
    setIssuedCredentials({
      credentials: [{
        email: created.user.email,
        temporaryPassword: created.temporaryPassword,
        temporaryPasswordExpiresAt: created.temporaryPasswordExpiresAt,
      }],
      failures: [],
    });
    loadUsersData(currentPage, selectedRole, searchQuery);
    loadDashboardData();
  };

  const handleResetPassword = async (user: User) => {
    const res = await apiClient.post(`/admin/users/${user.id}/reset-password`);
    setIssuedCredentials({ credentials: [{ email: user.email, ...res.data.data }], failures: [] });
    loadUsersData(currentPage, selectedRole, searchQuery);
  };

  const handleImportUsers = async (usersList: any[]) => {
    if (isDemoMode || serverUnavailableWarning) {
      const imported: User[] = usersList.map((u, i) => ({
        id: `usr-import-${Date.now()}-${i}`,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role || "STUDENT",
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      setUsers((prev) => [...imported, ...prev]);
      setTotalUsers((prev) => prev + imported.length);
      return;
    }
    const res = await apiClient.post("/admin/users/import", { users: usersList });
    setIssuedCredentials({ credentials: res.data.data.credentials ?? [], failures: res.data.data.errors ?? [] });
    loadUsersData(1, selectedRole);
    loadDashboardData();
  };

  const handleToggleUserStatus = async (id: string, isActive: boolean) => {
    if (isDemoMode || serverUnavailableWarning) {
      setUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, isActive } : u))
      );
      return;
    }
    await apiClient.patch(`/admin/users/${id}/status`, { isActive });
    loadUsersData(currentPage, selectedRole, searchQuery);
  };

  const handleUpdateUser = async (id: string, updatedData: any) => {
    if (isDemoMode || serverUnavailableWarning) {
      setUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, ...updatedData, updatedAt: new Date().toISOString() } : u))
      );
      return;
    }
    await apiClient.patch(`/admin/users/${id}`, updatedData);
    loadUsersData(currentPage, selectedRole, searchQuery);
    loadDashboardData();
  };

  const handleDeleteUser = async (id: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setTotalUsers((prev) => Math.max(0, prev - 1));
      return;
    }
    await apiClient.delete(`/admin/users/${id}`);
    loadUsersData(currentPage, selectedRole, searchQuery);
    loadDashboardData();
  };

  const handleUpdateRequest = async (
    id: string,
    status: string,
    notes?: string,
    assigneeId?: string
  ) => {
    if (isDemoMode || serverUnavailableWarning) {
      setAllRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: status as any,
                notes: notes !== undefined ? notes : r.notes,
                assigneeId: assigneeId !== undefined ? assigneeId : r.assigneeId,
              }
            : r
        )
      );
      setRecentRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: status as any,
                notes: notes !== undefined ? notes : r.notes,
                assigneeId: assigneeId !== undefined ? assigneeId : r.assigneeId,
              }
            : r
        )
      );
      return;
    }
    try {
      const call = requestUpdateCall(role, id, { status, notes, assigneeId });
      await apiClient.patch(call.url, call.body);
    } finally {
      // И после отказа: заявку мог закрыть другой сотрудник
      loadRequestsData();
      if (!requestsOnly) loadDashboardData();
    }
  };

  const handleCreateAnnouncement = async (title: string, category: string, content: string) => {
    if (isDemoMode || serverUnavailableWarning) {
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
    await apiClient.post("/admin/announcements", { title, category, content });
    loadDashboardData();
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      return;
    }
    await apiClient.delete(`/admin/announcements/${id}`);
    loadDashboardData();
  };

  const handleUpdateAnnouncement = async (
    id: string,
    title: string,
    category: string,
    content: string
  ) => {
    if (isDemoMode || serverUnavailableWarning) {
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === id ? { ...a, title, category, content } : a))
      );
      return;
    }
    await apiClient.put(`/admin/announcements/${id}`, { title, category, content });
    loadDashboardData();
  };

  // Story Management Actions
  const handleCreateStory = async (dto: {
    title: string;
    description: string;
    imageUrl?: string;
    linkUrl?: string;
    linkText?: string;
    expiresInDays?: number;
  }) => {
    if (isDemoMode || serverUnavailableWarning) {
      const newStory: Story = {
        id: `story-${Date.now()}`,
        title: dto.title,
        description: dto.description,
        imageUrl: dto.imageUrl,
        linkUrl: dto.linkUrl,
        linkText: dto.linkText,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + (dto.expiresInDays || 7) * 86400000).toISOString(),
        viewedBy: [],
      };
      setStories((prev) => [newStory, ...prev]);
      return;
    }
    await apiClient.post("/stories", dto);
    await loadStoriesData();
  };

  const handleUpdateStory = async (
    id: string,
    dto: {
      title: string;
      description: string;
      imageUrl?: string;
      linkUrl?: string;
      linkText?: string;
      expiresInDays?: number;
    }
  ) => {
    if (isDemoMode || serverUnavailableWarning) {
      setStories((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...dto } : s))
      );
      return;
    }
    await apiClient.put(`/stories/${id}`, dto);
    await loadStoriesData();
  };

  const handleDeleteStory = async (id: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setStories((prev) => prev.filter((s) => s.id !== id));
      return;
    }
    await apiClient.delete(`/stories/${id}`);
    await loadStoriesData();
  };

  // House Points Action
  const handleAwardHousePoints = async (data: {
    house: string;
    points: number;
    category: string;
    reason: string;
    studentId?: string;
  }) => {
    if (isDemoMode || serverUnavailableWarning) {
      setHouseStandings((prev) =>
        prev.map((s) =>
          s.house.toUpperCase() === data.house.toUpperCase()
            ? { ...s, totalPoints: s.totalPoints + data.points }
            : s
        )
      );
      const newTx: HouseTransaction = {
        id: `tx-${Date.now()}`,
        house: data.house,
        points: data.points,
        category: data.category,
        reason: data.reason,
        awardedBy: currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : "Администратор",
        createdAt: new Date().toISOString(),
      };
      setHouseTransactions((prev) => [newTx, ...prev]);
      return;
    }
    await apiClient.post("/houses/award", data);
    await loadHousesData();
  };

  // Boarding Leave Status Action
  const handleUpdateLeaveStatus = async (
    requestId: string,
    status: "APPROVED" | "REJECTED"
  ) => {
    if (isDemoMode || serverUnavailableWarning) {
      setBoardingLeaves((prev) =>
        prev.map((l) => (l.id === requestId ? { ...l, status } : l))
      );
      return;
    }
    await apiClient.patch(`/boarding/admin/leave-requests/${requestId}/status`, { status });
    await loadBoardingData();
  };

  const handleModerateRating = async (id: string, status: "APPROVED" | "HIDDEN") => {
    if (isDemoMode || serverUnavailableWarning) {
      setRatings((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r))
      );
      return;
    }
    await apiClient.patch(`/admin/ratings/${id}/status`, { status });
    await loadRatingsData();
  };

  const handleDeleteRating = async (id: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setRatings((prev) => prev.filter((r) => r.id !== id));
      return;
    }
    await apiClient.delete(`/admin/ratings/${id}`);
    await loadRatingsData();
  };

  // Feature 3: Schedule & Substitution Handlers
  const handleSubstituteTeacher = async (
    scheduleId: string,
    lessonId: string,
    newTeacherId: string,
    comment?: string
  ) => {
    if (isDemoMode || serverUnavailableWarning) {
      setSchedules((prev) =>
        prev.map((sch) => {
          if (sch.id !== scheduleId && !sch.lessons.some((l) => l.id === lessonId)) return sch;
          return {
            ...sch,
            lessons: sch.lessons.map((l) => {
              if (l.id !== lessonId) return l;
              return {
                ...l,
                teacherId: newTeacherId,
                homeworkDescription: comment
                  ? `${l.homeworkDescription ? l.homeworkDescription + " | " : ""}[Замена: ${comment}]`
                  : l.homeworkDescription,
              };
            }),
          };
        })
      );
      return;
    }
    await apiClient.patch(`/admin/schedules/lessons/${lessonId}/substitute`, {
      scheduleId,
      newTeacherId,
      comment,
    });
    await loadScheduleData();
  };

  const handleAddLesson = async (lessonData: any) => {
    if (isDemoMode || serverUnavailableWarning) {
      const newLesson = {
        id: `les-${Date.now()}`,
        subject: lessonData.subject,
        teacherId: lessonData.teacherId,
        startTime: lessonData.startTime,
        endTime: lessonData.endTime,
        room: lessonData.roomNumber,
        floor: lessonData.floor,
        homeworkDescription: lessonData.homeworkDescription,
      };
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === lessonData.scheduleId
            ? { ...s, lessons: [...s.lessons, newLesson] }
            : s
        )
      );
      return;
    }
    await apiClient.post("/admin/schedules/lessons", lessonData);
    await loadScheduleData();
  };

  const handleDeleteLesson = async (scheduleId: string, lessonId: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === scheduleId
            ? { ...s, lessons: s.lessons.filter((l) => l.id !== lessonId) }
            : s
        )
      );
      return;
    }
    await apiClient.delete(`/admin/schedules/${scheduleId}/lessons/${lessonId}`);
    await loadScheduleData();
  };

  const handleCreateSchedule = async (groupId: string, date: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      const newSchedule: Schedule = {
        id: `sch-${Date.now()}`,
        groupId,
        date,
        lessons: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setSchedules((prev) => [...prev, newSchedule]);
      return newSchedule;
    }
    const res = await apiClient.post("/admin/schedules", { groupId, date });
    await loadScheduleData();
    return res.data?.data;
  };

  const handleCreateSubject = async (name: string, description?: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      const newSub: Subject = {
        id: `sub-${Date.now()}`,
        name,
        description,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setSubjects((prev) => [...prev, newSub]);
      return;
    }
    await apiClient.post("/admin/subjects", { name, description });
    await loadScheduleData();
  };

  const handleDeleteSubject = async (id: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      return;
    }
    await apiClient.delete(`/admin/subjects/${id}`);
    await loadScheduleData();
  };

  const handleAssignTeacher = async (teacherId: string, subjectId: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setAssignments((prev) => [
        ...prev,
        {
          teacherId,
          subjectId,
          createdAt: new Date().toISOString(),
          subjectName: subjects.find((s) => s.id === subjectId)?.name,
        },
      ]);
      return;
    }
    await apiClient.post(`/admin/teachers/${teacherId}/subjects`, { subjectId });
    await loadScheduleData();
  };

  const handleRemoveAssignment = async (teacherId: string, subjectId: string) => {
    if (isDemoMode || serverUnavailableWarning) {
      setAssignments((prev) =>
        prev.filter((a) => !(a.teacherId === teacherId && a.subjectId === subjectId))
      );
      return;
    }
    await apiClient.delete(`/admin/teachers/${teacherId}/subjects/${subjectId}`);
    await loadScheduleData();
  };

  const handleTriggerPushAlerts = async () => {
    if (isDemoMode || serverUnavailableWarning) {
      return { sentCount: 2, checkedCount: 6 };
    }
    const res = await apiClient.post("/deadlines/check-alerts");
    return {
      sentCount: res.data.data?.sentCount ?? 0,
      checkedCount: res.data.data?.checkedCount ?? 0,
    };
  };

  if (!token && pendingPasswordChange) {
    return (
      <ForcedPasswordChange
        currentPassword={pendingPasswordChange.currentPassword}
        loginToken={pendingPasswordChange.loginToken}
        onChanged={(newToken) => {
          completeLogin(newToken, { ...pendingPasswordChange.user, mustChangePassword: false });
          setPendingPasswordChange(null);
        }}
        onCancel={() => setPendingPasswordChange(null)}
      />
    );
  }

  // If not authenticated, show Login View
  if (!token) {
    return <LoginModal onLogin={handleLogin} onDemoLogin={handleDemoLogin} />;
  }

  return (
    <div className="min-h-screen bg-surface">
      {/* Sidebar (Responsive drawer on mobile, static on desktop) */}
      <Sidebar
        currentTab={activeTab}
        requestsOnly={requestsOnly}
        onTabChange={(tab) => {
          setCurrentTab(tab);
          if (tab === "users") loadUsersData(1, selectedRole);
          if (tab === "schedule") loadScheduleData();
          if (tab === "requests") loadRequestsData();
          if (tab === "ratings") loadRatingsData();
          if (tab === "stories") loadStoriesData();
          if (tab === "houses") loadHousesData();
          if (tab === "boarding") loadBoardingData();
        }}
        onOpenAddUser={() => setIsAddUserOpen(true)}
        onLogout={handleLogout}
        userEmail={currentUser?.email}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Content Area */}
      <main className="lg:ml-72 ml-0 min-h-screen flex flex-col transition-all pb-20 lg:pb-0">
        {/* Top Header */}
        <Header
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (activeTab === "users") {
              loadUsersData(1, selectedRole, q);
            }
          }}
          adminName={currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : "Администратор"}
          adminEmail={currentUser?.email}
          urgentRequests={allRequests.filter(
            (r) => (r.priority === "URGENT" || r.priority === "HIGH") && r.status !== "COMPLETED"
          )}
          onNavigateTab={(tab) => setCurrentTab(tab)}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />

        {/* Informational Banner if in Demo or Fallback mode */}
        {(serverUnavailableWarning || isDemoMode) && (
          <div className="mx-4 sm:mx-8 mt-4 p-4 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center justify-between text-xs text-amber-900 shadow-sm animate-in fade-in">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-amber-600 text-xl">
                {isDemoMode ? "visibility" : "cloud_sync"}
              </span>
              <div>
                <p className="font-bold text-amber-950">
                  {isDemoMode ? "Демонстрационный режим UI" : "Автономный режим предпросмотра"}
                </p>
                <p className="text-[11px] text-amber-800/90 mt-0.5">
                  {isDemoMode
                    ? "Все данные загружены локально. Добавление пользователей, смена статусов и фильтры полностью интерактивны."
                    : (serverUnavailableWarning || "Данные отображаются в интерактивном режиме предпросмотра.")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-3 py-1 rounded-xl uppercase tracking-wider">
                {isDemoMode ? "Demo Mode" : "Pending Deploy"}
              </span>
            </div>
          </div>
        )}

        {/* View Routing Canvas */}
        <div className="flex-1 px-4 sm:px-8 py-6">
          <ErrorBoundary fallbackMessage="Произошла ошибка при отрисовке раздела. Нажмите кнопку, чтобы повторить попытку.">
            {activeTab === "dashboard" && (
              <DashboardView
                metrics={metrics}
                weeklyActivity={weeklyActivity}
                recentRequests={recentRequests}
                announcements={announcements}
                onOpenAddUser={() => setIsAddUserOpen(true)}
                onOpenCreateAnnouncement={() => setCurrentTab("announcements")}
                onNavigateTab={(tab) => setCurrentTab(tab)}
              />
            )}

            {activeTab === "users" && (
              <UsersView
                users={users}
                totalUsers={totalUsers}
                currentPage={currentPage}
                totalPages={totalPages}
                selectedRole={selectedRole}
                onRoleFilter={(role?: Role) => {
                  setSelectedRole(role);
                  loadUsersData(1, role, searchQuery);
                }}
                onSearch={(q) => {
                  setSearchQuery(q);
                  loadUsersData(1, selectedRole, q);
                }}
                onPageChange={(p) => loadUsersData(p, selectedRole, searchQuery)}
                onToggleStatus={handleToggleUserStatus}
                onDeleteUser={handleDeleteUser}
                onUpdateUser={handleUpdateUser}
                onResetPassword={handleResetPassword}
                onOpenAddModal={() => setIsAddUserOpen(true)}
                onOpenImportModal={() => setIsImportOpen(true)}
                onOpenImportMeshModal={() => setIsImportMeshGradesOpen(true)}
              />
            )}

            {activeTab === "schedule" && (
              <ScheduleView
                schedules={schedules}
                subjects={subjects}
                teachers={scheduleTeachers.length > 0 ? scheduleTeachers : users.filter((u) => u.role === "TEACHER")}
                allUsers={allGymnasiumUsers.length > 0 ? allGymnasiumUsers : users}
                assignments={assignments}
                onSubstituteTeacher={handleSubstituteTeacher}
                onAddLesson={handleAddLesson}
                onDeleteLesson={handleDeleteLesson}
                onCreateSchedule={handleCreateSchedule}
                onCreateSubject={handleCreateSubject}
                onDeleteSubject={handleDeleteSubject}
                onAssignTeacher={handleAssignTeacher}
                onRemoveAssignment={handleRemoveAssignment}
                onTriggerPushAlerts={handleTriggerPushAlerts}
                onOpenImportMeshModal={() => setIsImportMeshGradesOpen(true)}
              />
            )}

            {activeTab === "canteen" && (
              <CanteenView isDemoMode={isDemoMode} />
            )}

            {activeTab === "requests" && (
              <RequestsView
                requests={allRequests}
                onUpdateRequest={handleUpdateRequest}
                isQueueOnly={requestsOnly}
              />
            )}

            {activeTab === "ratings" && (
              <RatingsView
                ratings={ratings}
                teachers={scheduleTeachers.length > 0 ? scheduleTeachers : users.filter((u) => u.role === "TEACHER")}
                allUsers={allGymnasiumUsers.length > 0 ? allGymnasiumUsers : users}
                onModerateRating={handleModerateRating}
                onDeleteRating={handleDeleteRating}
              />
            )}

            {activeTab === "announcements" && (
              <AnnouncementsView
                announcements={announcements}
                onCreateAnnouncement={handleCreateAnnouncement}
                onUpdateAnnouncement={handleUpdateAnnouncement}
                onDeleteAnnouncement={handleDeleteAnnouncement}
              />
            )}

            {activeTab === "stories" && (
              <StoriesView
                stories={stories}
                onCreateStory={handleCreateStory}
                onUpdateStory={handleUpdateStory}
                onDeleteStory={handleDeleteStory}
              />
            )}

            {activeTab === "houses" && (
              <HousesView
                standings={houseStandings}
                transactions={houseTransactions}
                onAwardPoints={handleAwardHousePoints}
              />
            )}

            {activeTab === "boarding" && (
              <BoardingView
                roster={boardingRoster}
                leaveRequests={boardingLeaves}
                onUpdateLeaveStatus={handleUpdateLeaveStatus}
                onRefresh={loadBoardingData}
              />
            )}

            {activeTab === "audit" && (
              <AuditLogView
                logs={auditLogs}
                onRefresh={loadAuditLogsData}
                isLoading={isAuditLoading}
              />
            )}
          </ErrorBoundary>
        </div>
      </main>

      {/* Modals */}
      {issuedCredentials && (
        <TemporaryPasswordModal
          credentials={issuedCredentials.credentials}
          failures={issuedCredentials.failures}
          onClose={() => setIssuedCredentials(null)}
        />
      )}

      <AddUserModal
        isOpen={isAddUserOpen}
        onClose={() => setIsAddUserOpen(false)}
        onSubmit={handleAddUser}
      />

      <ImportCsvModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportUsers}
      />

      <ImportMeshGradesModal
        isOpen={isImportMeshGradesOpen}
        onClose={() => setIsImportMeshGradesOpen(false)}
        onSuccess={() => {
          loadUsersData(currentPage, selectedRole, searchQuery);
        }}
      />

      {/* Mobile Bottom Navigation Bar (Visible only on mobile lg:hidden); у STAFF один раздел */}
      {!requestsOnly && (
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200/80 dark:border-slate-800 z-30 px-3 py-1.5 flex items-center justify-around shadow-lg">
        <button
          onClick={() => setCurrentTab("dashboard")}
          className={`flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            currentTab === "dashboard"
              ? "text-red-900 dark:text-red-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          }`}
        >
          <span className="material-symbols-outlined text-xl">dashboard</span>
          <span className="text-[10px] leading-tight">Дашборд</span>
        </button>

        <button
          onClick={() => {
            setCurrentTab("requests");
            loadRequestsData();
          }}
          className={`flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            currentTab === "requests"
              ? "text-red-900 dark:text-red-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          }`}
        >
          <span className="material-symbols-outlined text-xl">pending_actions</span>
          <span className="text-[10px] leading-tight">Заявки</span>
        </button>

        <button
          onClick={() => {
            setCurrentTab("schedule");
            loadScheduleData();
          }}
          className={`flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            currentTab === "schedule"
              ? "text-red-900 dark:text-red-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          }`}
        >
          <span className="material-symbols-outlined text-xl">calendar_month</span>
          <span className="text-[10px] leading-tight">Расписание</span>
        </button>

        <button
          onClick={() => {
            setCurrentTab("users");
            loadUsersData(1, selectedRole);
          }}
          className={`flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl transition-colors cursor-pointer ${
            currentTab === "users"
              ? "text-red-900 dark:text-red-400 font-bold"
              : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          }`}
        >
          <span className="material-symbols-outlined text-xl">school</span>
          <span className="text-[10px] leading-tight">Ученики</span>
        </button>

        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-xl">menu</span>
          <span className="text-[10px] leading-tight">Еще</span>
        </button>
      </nav>
      )}
    </div>
  );
}

export default App;
