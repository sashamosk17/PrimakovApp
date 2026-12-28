import { parsePage } from "./features/users/contracts";
import { useUsers } from "./features/users/useUsers";
import { useAnnouncements } from "./features/announcements/useAnnouncements";
import { useSection } from "./app/useSection";
import { logFailure } from "./app/logFailure";
import { clearDraft } from "./app/draft";
import { endSession, parseProfile, parseLogin, type SessionProfile } from "./app/session";
import { MobileNav } from "./components/MobileNav";
import { Icon } from "./components/ui/Icon";
import { useState, useEffect, useCallback } from "react";
import { apiClient } from "./api/client";
import { isRequestsOnly, requestsListPath, requestUpdateCall } from "./access";
import { assignableStaff, loadAssignable, type Assignee } from "./features/requests/assignees";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { DashboardView } from "./features/dashboard/DashboardView";
import { UsersView } from "./features/users/UsersView";
import { RequestsView } from "./pages/RequestsView";
import { RatingsView } from "./pages/RatingsView";
import { AnnouncementsView } from "./features/announcements/AnnouncementsView";
import { StoriesView } from "./pages/StoriesView";
import { storyImportApi } from "./api/importApi";
import { QuotesView } from "./features/quotes/QuotesView";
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
  MOCK_STORY_LIKES,
  MOCK_HOUSES_STANDINGS,
  MOCK_HOUSE_TRANSACTIONS,
  MOCK_BOARDING_ROSTER,
  MOCK_LEAVE_REQUESTS,
  MOCK_AUDIT_LOGS,
} from "./data/mockData";
import type {
  User,
  DashboardMetrics,
  HomeworkUpdate,
  MetricSources,
  ActivityPoint,
  ServiceRequest,
  TeacherRating,
  Announcement,
  Subject,
  Schedule,
  TeacherAssignment,
  Story,
  StoryLike,
  HouseStanding,
  HouseTransaction,
  BoardingRosterItem,
  WeekendLeaveRequest,
  AuditLogEntry,
} from "./types";

export function App() {
  const [generation, reset] = useState(0);
  useEffect(() => {
    function logout() {
      clearDraft();
      history.replaceState(null, "", location.pathname + location.search);
      reset(v => v + 1);
    }
    window.addEventListener("primakov:logout", logout);
    return () => window.removeEventListener("primakov:logout", logout);
  }, []);
  return <Workspace key={generation} />;
}

function Workspace() {
  const [currentUser, setCurrentUser] = useState(() => parseProfile(localStorage.getItem("primakov_admin_user")));
  const [token, setToken] = useState(() => currentUser ? localStorage.getItem("primakov_admin_token") : null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(
    () => token === "demo-admin-token" && localStorage.getItem("primakov_demo_mode") === "true"
  );
  const [dashboardWarning, setDashboardWarning] = useState<string | null>(null);

  const role: string | undefined = currentUser?.role;
  const requestsOnly = isRequestsOnly(role);
  // STAFF остаётся на заявках, какой бы раздел ни был открыт до него
  const [activeTab, setCurrentTab] = useSection(requestsOnly, Boolean(token));
  const { users, setUsers, totalUsers, setTotalUsers, currentPage, totalPages, selectedRole,
    searchQuery, search, filter, setCurrentPage, failed: usersFailed, loading: usersLoading,
    reload: reloadUsers } = useUsers(Boolean(token) && activeTab === "users", isDemoMode);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Dashboard Data (loaded from real backend)
  const [metricSources, setMetricSources] = useState<MetricSources>();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => isDemoMode ? MOCK_METRICS : null);
  const [weeklyActivity, setWeeklyActivity] = useState<ActivityPoint[]>(() => isDemoMode ? MOCK_WEEKLY_ACTIVITY : []);
  const [recentRequests, setRecentRequests] = useState<ServiceRequest[]>(() => isDemoMode ? MOCK_REQUESTS : []);
  const [recentAnnouncements, setRecentAnnouncements] = useState<Announcement[]>([]);
  const { announcements, classes: announcementClasses, setAnnouncements, handleCreateAnnouncement, handleUpdateAnnouncement,
    handleDeleteAnnouncement, failed: announcementsFailed, retry: retryAnnouncements } =
    useAnnouncements(Boolean(token) && activeTab === "announcements", isDemoMode);

  // Users Data
  const [staff, setStaff] = useState<Assignee[]>(() => isDemoMode ? assignableStaff(MOCK_USERS) : []);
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
  const [pendingPasswordChange, setPendingPasswordChange] = useState<{ currentPassword: string; loginToken: string; user: SessionProfile } | null>(null);

  const completeLogin = (tokenVal: string, user: SessionProfile) => {
    localStorage.setItem("primakov_admin_token", tokenVal);
    localStorage.setItem("primakov_admin_user", JSON.stringify(user));
    localStorage.removeItem("primakov_demo_mode");
    setIsDemoMode(false);
    setDashboardWarning(null);
    setToken(tokenVal);
    setCurrentUser(user);
  };

  // Login handler
  const handleLogin = async (email: string, pass: string) => {
    const res = await apiClient.post("/auth/login", { email, password: pass });
    const {user, token: tokenVal} = parseLogin(res.data?.data);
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
    setDashboardWarning(null);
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

  const handleLogout = endSession;

  // Fetch Dashboard Stats
  const loadDashboardData = useCallback(async () => {
    if (isDemoMode) {
      setMetrics(MOCK_METRICS);
      setWeeklyActivity(MOCK_WEEKLY_ACTIVITY);
      setRecentRequests(MOCK_REQUESTS);
      setAnnouncements(MOCK_ANNOUNCEMENTS);
      return;
    }
    setMetrics(null);
    setDashboardWarning(null);
    try {
      const res = await apiClient.get("/admin/dashboard");
      if (res.data?.status !== "success" || !res.data.data?.metrics) throw new Error("Missing metrics");
      if (res.data.status === "success") {
        setMetrics(res.data.data.metrics);
        setMetricSources(res.data.data.sources);
        setWeeklyActivity(res.data.data.weeklyActivity || []);
        setRecentRequests(res.data.data.recentRequests || []);
        setRecentAnnouncements((res.data.data.recentAnnouncements ?? []).slice(0, 5));
        setDashboardWarning(null);
      }
    } catch (err: any) {
      logFailure("dashboard stats", err);
      setDashboardWarning("Не удалось загрузить сводку. Остальные разделы работают напрямую с сервером.");
    }
  }, [isDemoMode]);

  // Fetch Requests
  const loadRequestsData = useCallback(async () => {
    if (isDemoMode) {
      setAllRequests(MOCK_REQUESTS);
      setStaff(assignableStaff(MOCK_USERS));
      return;
    }
    try {
      const res = await apiClient.get(requestsListPath(role));
      if (res.data.status === "success") {
        setAllRequests(res.data.data);
      }
      // Список сотрудников для назначения доступен только администраторам
      if (role === "ADMIN" || role === "SUPERADMIN") {
        setStaff(await loadAssignable(async (staffRole, page) =>
          parsePage((await apiClient.get("/admin/users", { params: { role: staffRole, page, limit: 100 } })).data.data)
        ));
      }
    } catch (err) {
      logFailure("requests", err);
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
      logFailure("ratings", err);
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
        setScheduleTeachers(parsePage(teachersRes.value.data.data).users);
      }
      if (allUsersRes.status === "fulfilled" && allUsersRes.value.data.data?.users) {
        setAllGymnasiumUsers(parsePage(allUsersRes.value.data.data).users);
      }
    } catch (err) {
      logFailure("schedule data", err);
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
      logFailure("stories", err);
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
      logFailure("houses", err);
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
      logFailure("boarding data", err);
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
      logFailure("audit logs", err);
    } finally {
      setIsAuditLoading(false);
    }
  }, [isDemoMode]);

  // Initial load when token is present
  useEffect(() => {
    if (token) void loadRequestsData();
  }, [token, loadRequestsData]);

  useEffect(() => {
    if (!token || isDemoMode) return;
    switch (activeTab) {
      case "dashboard": void loadDashboardData(); break;
      case "ratings": void loadRatingsData(); void loadScheduleData(); break;
      case "schedule": void loadScheduleData(); break;
      case "stories": void loadStoriesData(); break;
      case "houses": void loadHousesData(); break;
      case "boarding": void loadBoardingData(); break;
      case "audit": void loadAuditLogsData(); break;
    }
  }, [token, isDemoMode, activeTab, loadDashboardData, loadRatingsData, loadScheduleData,
      loadStoriesData, loadHousesData, loadBoardingData, loadAuditLogsData]);

  // Actions
  const handleAddUser = async (data: any) => {
    if (isDemoMode) {
      const newUser: User = {
        id: `usr-${Date.now()}`,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        role: data.role,
        isBoarding: data.isBoarding,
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
    reloadUsers();
    loadDashboardData();
  };

  const handleResetPassword = async (user: User) => {
    if (isDemoMode) {
      window.alert("Сброс пароля недоступен в демонстрационном режиме.");
      return;
    }
    const res = await apiClient.post(`/admin/users/${user.id}/reset-password`);
    setIssuedCredentials({ credentials: [{ email: user.email, ...res.data.data }], failures: [] });
    reloadUsers();
  };

  const handleImportUsers = async (usersList: any[]) => {
    if (isDemoMode) {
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
    reloadUsers();
    loadDashboardData();
  };

  const handleToggleUserStatus = async (id: string, isActive: boolean) => {
    if (isDemoMode) {
      setUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, isActive } : u))
      );
      return;
    }
    await apiClient.patch(`/admin/users/${id}/status`, { isActive });
    reloadUsers();
  };

  const handleUpdateUser = async (id: string, updatedData: any) => {
    if (isDemoMode) {
      setUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, ...updatedData, updatedAt: new Date().toISOString() } : u))
      );
      return;
    }
    await apiClient.patch(`/admin/users/${id}`, updatedData);
    reloadUsers();
    loadDashboardData();
  };

  const handleDeleteUser = async (id: string) => {
    if (isDemoMode) {
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setTotalUsers((prev) => Math.max(0, prev - 1));
      return;
    }
    await apiClient.delete(`/admin/users/${id}`);
    reloadUsers();
    loadDashboardData();
  };

  const handleUpdateRequest = async (
    id: string,
    status: string,
    notes?: string,
    assigneeId?: string | null
  ) => {
    if (isDemoMode) {
      setAllRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: status as any,
                notes: notes !== undefined ? notes : r.notes,
                assigneeId: assigneeId !== undefined ? assigneeId ?? undefined : r.assigneeId,
                assigneeName: assigneeId === undefined ? r.assigneeName : staff.find((s) => s.id === assigneeId)?.name,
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
                assigneeId: assigneeId !== undefined ? assigneeId ?? undefined : r.assigneeId,
                assigneeName: assigneeId === undefined ? r.assigneeName : staff.find((s) => s.id === assigneeId)?.name,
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

  // Story Management Actions
  const handleCreateStory = async (dto: {
    title: string;
    description: string;
    imageUrl?: string;
    musicUrl?: string;
    linkUrl?: string;
    linkText?: string;
    expiresInDays?: number;
  }) => {
    if (isDemoMode) {
      const newStory: Story = {
        id: `story-${Date.now()}`,
        title: dto.title,
        description: dto.description,
        imageUrl: dto.imageUrl,
        musicUrl: dto.musicUrl,
        linkUrl: dto.linkUrl,
        linkText: dto.linkText,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + (dto.expiresInDays || 7) * 86400000).toISOString(),
        viewed: false,
        viewCount: 0,
        likeCount: 0,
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
      musicUrl?: string;
      linkUrl?: string;
      linkText?: string;
      expiresInDays?: number;
    }
  ) => {
    if (isDemoMode) {
      setStories((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...dto } : s))
      );
      return;
    }
    await apiClient.put(`/stories/${id}`, dto);
    await loadStoriesData();
  };

  const loadStoryLikes = async (id: string): Promise<StoryLike[]> => {
    if (isDemoMode) return MOCK_STORY_LIKES[id] ?? [];
    const res = await apiClient.get(`/stories/${id}/likes`);
    return res.data.data;
  };

  const uploadStoryMusic = async (file: File): Promise<string> => {
    if (isDemoMode) throw new Error("Upload is unavailable in demo mode");
    // Тип браузера бывает video/mp4 для .m4a; формат сервер всё равно определяет по содержимому
    const res = await apiClient.post("/stories/music", file, {
      headers: { "Content-Type": "application/octet-stream" },
      timeout: 120000,
      silent: true,
    });
    return res.data.data.url;
  };

  const handleDeleteStory = async (id: string) => {
    if (isDemoMode) {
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
    if (isDemoMode) {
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
    if (isDemoMode) {
      setBoardingLeaves((prev) =>
        prev.map((l) => (l.id === requestId ? { ...l, status } : l))
      );
      return;
    }
    await apiClient.patch(`/boarding/admin/leave-requests/${requestId}/status`, { status });
    await loadBoardingData();
  };

  const handleMarkDeparture = async (studentId: string, departed: boolean) => {
    if (isDemoMode) {
      const departure = { departed, markedAt: new Date().toISOString(), markedByName: null };
      setBoardingRoster((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, departure } : r)));
      return;
    }
    await apiClient.post("/boarding/admin/departures", { studentId, departed }, { silent: true });
    await loadBoardingData();
  };

  const handleModerateRating = async (id: string, status: "APPROVED" | "HIDDEN") => {
    if (isDemoMode) {
      setRatings((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r))
      );
      return;
    }
    await apiClient.patch(`/admin/ratings/${id}/status`, { status });
    await loadRatingsData();
  };

  const handleDeleteRating = async (id: string) => {
    if (isDemoMode) {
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
    if (isDemoMode) {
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
    if (isDemoMode) {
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

  const handleUpdateHomework = async (lessonId: string, homework: string | null): Promise<HomeworkUpdate> => {
    if (isDemoMode) {
      const homeworkDescription = homework ?? undefined;
      setSchedules((prev) =>
        prev.map((s) => ({
          ...s,
          lessons: s.lessons.map((l) => (l.id === lessonId ? { ...l, hasHomework: Boolean(homework), homeworkDescription } : l)),
        }))
      );
      return { id: lessonId, hasHomework: Boolean(homework), homeworkDescription: homework, deadlines: { created: 0, updated: 0, removed: 0 } };
    }
    const res = await apiClient.patch(`/admin/schedules/lessons/${lessonId}/homework`, { homeworkDescription: homework });
    const saved: HomeworkUpdate = res.data.data;
    setSchedules((prev) =>
      prev.map((s) => ({
        ...s,
        lessons: s.lessons.map((l) => (l.id === lessonId
          ? { ...l, hasHomework: saved.hasHomework, homeworkDescription: saved.homeworkDescription ?? undefined }
          : l)),
      }))
    );
    return saved;
  };

  const handleDeleteLesson = async (scheduleId: string, lessonId: string) => {
    if (isDemoMode) {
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
    if (isDemoMode) {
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
    if (isDemoMode) {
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
    if (isDemoMode) {
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      return;
    }
    await apiClient.delete(`/admin/subjects/${id}`);
    await loadScheduleData();
  };

  const handleAssignTeacher = async (teacherId: string, subjectId: string) => {
    if (isDemoMode) {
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
    if (isDemoMode) {
      setAssignments((prev) =>
        prev.filter((a) => !(a.teacherId === teacherId && a.subjectId === subjectId))
      );
      return;
    }
    await apiClient.delete(`/admin/teachers/${teacherId}/subjects/${subjectId}`);
    await loadScheduleData();
  };

  const handleTriggerPushAlerts = async () => {
    if (isDemoMode) {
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
        onTabChange={setCurrentTab}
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
          showSearch={activeTab === "users"}
          onSearchChange={search}
          adminName={currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : "Администратор"}
          adminEmail={currentUser?.email}
          urgentRequests={allRequests.filter(
            (r) => (r.priority === "URGENT" || r.priority === "HIGH") && r.status !== "COMPLETED"
          )}
          onNavigateTab={(tab) => setCurrentTab(tab)}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />

        {/* Informational Banner if in demo mode or dashboard failure */}
        {(dashboardWarning || isDemoMode) && (
          <div className="mx-4 sm:mx-8 mt-4 p-4 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center justify-between text-xs text-amber-900 shadow-sm animate-in fade-in">
            <div className="flex items-center gap-3">
              <Icon className="text-amber-600 text-xl" name={isDemoMode ? "visibility" : "cloud_sync"} />
              <div>
                <p className="font-bold text-amber-950">
                  {isDemoMode ? "Демонстрационный режим UI" : "Сводка недоступна"}
                </p>
                <p className="text-[11px] text-amber-800/90 mt-0.5">
                  {isDemoMode
                    ? "Все данные загружены локально. Добавление пользователей, смена статусов и фильтры полностью интерактивны."
                    : dashboardWarning}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-3 py-1 rounded-xl uppercase tracking-wider">
                {isDemoMode ? "Demo Mode" : "Dashboard"}
              </span>
            </div>
          </div>
        )}

        {/* View Routing Canvas */}
        <div className="flex-1 px-4 sm:px-8 py-6">
          <ErrorBoundary fallbackMessage="Произошла ошибка при отрисовке раздела. Нажмите кнопку, чтобы повторить попытку.">
            {activeTab === "dashboard" && !metrics && (dashboardWarning
              ? <button onClick={loadDashboardData}>Повторить</button> : <progress aria-label="Загрузка" />)}
            {activeTab === "dashboard" && metrics && (
              <DashboardView
                demo={isDemoMode}
                metrics={metrics}
                sources={metricSources}
                weeklyActivity={weeklyActivity}
                recentRequests={recentRequests}
                announcements={isDemoMode ? announcements.slice(0, 5) : recentAnnouncements}
                onOpenAddUser={() => setIsAddUserOpen(true)}
                onOpenCreateAnnouncement={() => setCurrentTab("announcements")}
                onNavigateTab={(tab) => setCurrentTab(tab)}
              />
            )}

            {activeTab === "users" && usersLoading && <progress aria-label="Загрузка" />}
            {activeTab === "users" && usersFailed && <button onClick={reloadUsers}>Список недоступен. Повторить</button>}
            {activeTab === "users" && (
              <UsersView
                users={users}
                totalUsers={totalUsers}
                currentPage={currentPage}
                totalPages={totalPages}
                selectedRole={selectedRole}
                onRoleFilter={filter}
                onSearch={search}
                query={searchQuery}
                onPageChange={setCurrentPage}
                onToggleStatus={handleToggleUserStatus}
                onDeleteUser={handleDeleteUser}
                onUpdateUser={handleUpdateUser}
                onResetPassword={handleResetPassword}
                onOpenAddModal={() => setIsAddUserOpen(true)}
                onOpenImportModal={() => setIsImportOpen(true)}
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
                onUpdateHomework={handleUpdateHomework}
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
                staff={staff}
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

            {activeTab === "announcements" && announcementsFailed && <button onClick={retryAnnouncements}>Не удалось загрузить список. Повторить</button>}
            {activeTab === "announcements" && (
              <AnnouncementsView
                isDemoMode={isDemoMode}
                announcements={announcements}
                classes={announcementClasses}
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
                onLoadLikes={loadStoryLikes}
                onUploadMusic={uploadStoryMusic}
                importApi={isDemoMode ? undefined : storyImportApi}
                onImported={loadStoriesData}
              />
            )}

            {activeTab === "quotes" && <QuotesView isDemoMode={isDemoMode} />}

            {activeTab === "houses" && (
              <HousesView
                standings={houseStandings}
                transactions={houseTransactions}
                onAwardPoints={handleAwardHousePoints}
                canImport={role === "ADMIN" || role === "SUPERADMIN"}
                onImported={() => void loadHousesData()}
              />
            )}

            {activeTab === "boarding" && (
              <BoardingView
                roster={boardingRoster}
                leaveRequests={boardingLeaves}
                onUpdateLeaveStatus={handleUpdateLeaveStatus}
                onRefresh={loadBoardingData}
                onMarkDeparture={handleMarkDeparture}
                isDemoMode={isDemoMode}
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

      {isAddUserOpen && (
        <AddUserModal
          onClose={() => setIsAddUserOpen(false)}
          onSubmit={handleAddUser}
        />
      )}

      <ImportCsvModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportUsers}
      />

      <ImportMeshGradesModal
        isOpen={isImportMeshGradesOpen}
        onClose={() => setIsImportMeshGradesOpen(false)}
        onSuccess={() => {
          reloadUsers();
        }}
      />

      {/* Mobile Bottom Navigation Bar (Visible only on mobile lg:hidden); у STAFF один раздел */}
      {!requestsOnly && (
      <MobileNav currentTab={activeTab} onTabChange={setCurrentTab} onMenu={() => setIsMobileMenuOpen(true)} />
      )}
    </div>
  );
}

export default App;
