"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useSocket } from "@/components/providers/SocketProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  Loader2,
  Users,
  AlertCircle,
  CheckCircle2,
  Check,
  Lock,
  ChevronLeft,
  Settings2,
  UserPlus,
  FileEdit,
  Printer,
  Layers,
  ShoppingBag,
  UserRound,
  Globe,
  Gift,
  ArrowRight,
  ArrowRightLeft,
  RefreshCw,
  CalendarDays,
  UtensilsCrossed,
  Percent,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import NetworkErrorPanel from "@/components/common/NetworkErrorPanel";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";
import NotificationBell from "@/components/common/NotificationBell";
import { employeeFetch } from "@/lib/employeeFetch";
import { isSalesAdminRole } from "@/utils/roles";
import { isDayDiscountManagerRole } from "@/lib/orders/dayDiscount";
import { resolveDocumentId, sessionOwnsTable, formatTableLocation } from "@/utils/orderDisplay";
import { cn } from "@/lib/utils";

const SALES_FLOOR_STORAGE_KEY = "sales-active-floor-id";

const FLOOR_TABLE_LEGEND = [
  { label: "Available", className: "bg-surface border border-border" },
  { label: "Serving", className: "bg-sky-400 border border-sky-500" },
  { label: "Payment", className: "bg-emerald-500 border border-emerald-600" },
  { label: "Ordering", className: "bg-primary border border-primary" },
  { label: "Combined", className: "bg-violet-500 border border-violet-600" },
  { label: "Booked", className: "bg-destructive border border-destructive" },
];

const OPEN_ORDER_STATUSES = new Set(["PENDING", "CONFIRMED"]);

function isFloorOrderPaid(order) {
  return (
    String(order?.paymentStatus || "").toUpperCase() === "PAID" ||
    String(order?.status || "").toUpperCase() === "PAID"
  );
}

function isFloorOrderOpen(order) {
  const status = String(order?.status || "").toUpperCase();
  return OPEN_ORDER_STATUSES.has(status) && !isFloorOrderPaid(order);
}

function readUrlFloorId() {
  if (typeof window === "undefined") return null;
  try {
    return new URLSearchParams(window.location.search).get("floor");
  } catch {
    return null;
  }
}

function readStoredFloorId() {
  if (typeof window === "undefined") return null;
  try {
    const value =
      window.localStorage.getItem(SALES_FLOOR_STORAGE_KEY) ||
      window.sessionStorage.getItem(SALES_FLOOR_STORAGE_KEY) ||
      null;
    if (!value || value === "[object Object]") return null;
    return value;
  } catch {
    return null;
  }
}

function storeFloorId(id) {
  const value = id && String(id) !== "[object Object]" ? String(id) : "";
  try {
    if (value) {
      window.localStorage.setItem(SALES_FLOOR_STORAGE_KEY, value);
      window.sessionStorage.setItem(SALES_FLOOR_STORAGE_KEY, value);
    }
  } catch {
    /* ignore */
  }
}

function findSessionsForTable(sessions, tableId) {
  const id = resolveDocumentId(tableId);
  if (!id) return [];
  return (sessions || []).filter((session) => sessionOwnsTable(session, id));
}

function findSessionForTable(sessions, tableId) {
  const list = findSessionsForTable(sessions, tableId);
  return list[0] || null;
}

export default function SalesFloorPage() {
  const router = useRouter();
  const { socket } = useSocket();
  const { user: currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [floorData, setFloorData] = useState({
    floors: [],
    tables: [],
    sessions: [],
    activeFloorId: null,
  });
  const [activeEmployees, setActiveEmployees] = useState([]);
  const [onlineStaff, setOnlineStaff] = useState({ count: 0, online: [] });
  const [orderAttention, setOrderAttention] = useState({
    takeAwayUnpaid: 0,
    staffUnpaid: 0,
    onlineOpen: 0,
    upcomingOffers: 0,
    pendingReservations: 0,
  });
  const [scale, setScale] = useState(1);
  const floorViewportRef = React.useRef(null);
  const selectedFloorIdRef = React.useRef(readStoredFloorId());
  const hasLoadedRef = React.useRef(false);
  const [selectedFloorId, setSelectedFloorId] = useState(
    selectedFloorIdRef.current,
  );
  const [floorLoading, setFloorLoading] = useState(false);
  const [gridMode, setGridMode] = useState("lines"); // "lines" | "dots" | "none"

  // Modals
  const [selectedTable, setSelectedTable] = useState(null);
  const [showStartSession, setShowStartSession] = useState(false);
  const [showTableActions, setShowTableActions] = useState(false);
  const [showAdminOverride, setShowAdminOverride] = useState(false);
  const [adminOverrideReason, setAdminOverrideReason] = useState("");
  const [priorDayModalDismissed, setPriorDayModalDismissed] = useState(false);
  const [isReleasingPriorTables, setIsReleasingPriorTables] = useState(false);

  // Action Sub-views
  const [actionView, setActionView] = useState("MAIN"); // MAIN, GUESTS, TRANSFER, TRANSFER_CONFIRM, MOVE_TABLE, RECONFIGURE

  // Form States
  const [guestCount, setGuestCount] = useState(1);
  const [effectiveSeatCount, setEffectiveSeatCount] = useState(1);
  const [selectedLinkedTableIds, setSelectedLinkedTableIds] = useState([]);
  const [selectedSharedSeats, setSelectedSharedSeats] = useState([]);
  const [selectedMoveTargetTableId, setSelectedMoveTargetTableId] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [pendingTransferEmployee, setPendingTransferEmployee] = useState(null);

  const loadOnlineStaff = useCallback(async () => {
    try {
      const res = await employeeFetch("/api/sales/online");
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setOnlineStaff({
          count: json.data.count || 0,
          online: json.data.online || [],
        });
      }
    } catch {
      /* non-blocking */
    }
  }, []);

  const loadOrderAttention = useCallback(async () => {
    try {
      const [todayRes, upcomingRes, resCountRes] = await Promise.all([
        employeeFetch("/api/orders/employee?today=true"),
        employeeFetch("/api/sales/upcoming-offers?pendingCount=true"),
        employeeFetch("/api/sales/reservations?pendingCount=true"),
      ]);
      const json = await todayRes.json();
      const upcomingJson = await upcomingRes.json();
      const resCountJson = await resCountRes.json();
      if (!todayRes.ok || !json.success) return;
      const orders = Array.isArray(json.data) ? json.data : [];
      let takeAwayUnpaid = 0;
      let staffUnpaid = 0;
      let onlineOpen = 0;
      for (const order of orders) {
        if (!isFloorOrderOpen(order)) continue;
        const source = String(order.source || "").toUpperCase();
        if (source === "WALK_IN") takeAwayUnpaid += 1;
        else if (source === "STAFF") staffUnpaid += 1;
        else if (source === "ONLINE") onlineOpen += 1;
      }
      setOrderAttention({
        takeAwayUnpaid,
        staffUnpaid,
        onlineOpen,
        upcomingOffers:
          upcomingRes.ok && upcomingJson.success
            ? Number(upcomingJson.data?.pendingCount || 0)
            : 0,
        pendingReservations:
          resCountRes.ok && resCountJson.success
            ? Number(resCountJson.data?.pendingCount || 0)
            : 0,
      });
    } catch {
      /* non-blocking */
    }
  }, []);

  const currentUserRef = React.useRef(null);
  currentUserRef.current = currentUser;

  const loadData = useCallback(async (floorIdOverride, options = {}) => {
    const silent = Boolean(options.silent);
    try {
      if (!hasLoadedRef.current) setLoading(true);
      else if (!silent) setFloorLoading(true);

      // Auth user comes from SalesAppShell (/api/auth/me) via AuthProvider — do not refetch here.
      const user = currentUserRef.current;

      const preferredFloor =
        resolveDocumentId(floorIdOverride) ||
        resolveDocumentId(readUrlFloorId()) ||
        resolveDocumentId(selectedFloorIdRef.current) ||
        resolveDocumentId(readStoredFloorId()) ||
        resolveDocumentId(user?.defaultFloor) ||
        null;
      const floorQuery = preferredFloor
        ? `?floorId=${encodeURIComponent(String(preferredFloor))}`
        : "";
      const floorRes = await employeeFetch(`/api/sales/floor${floorQuery}`);
      const floorJson = await floorRes.json();
      if (floorRes.ok && floorJson.success && floorJson.data) {
        setLoadError(null);
        setFloorData(floorJson.data);
        if (floorJson.data.activeFloorId) {
          const nextId = String(floorJson.data.activeFloorId);
          selectedFloorIdRef.current = nextId;
          setSelectedFloorId(nextId);
          storeFloorId(nextId);
        }
      } else if (!silent) {
        const msg = floorJson.message || "Failed to load floor data";
        setLoadError(msg);
        toast.error(msg);
        return;
      }

      // Heavy side-loads only on full (non-silent) refresh
      if (!silent) {
        const empRes = await employeeFetch("/api/sales/employees");
        const empData = await empRes.json();
        if (empRes.ok && empData.success) {
          setActiveEmployees(empData.data || []);
        }
        await loadOnlineStaff();
        await loadOrderAttention();
      }
    } catch (err) {
      if (!silent) {
        setLoadError("Failed to load floor data");
        toast.error("Failed to load floor data");
      }
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setFloorLoading(false);
    }
  }, [loadOnlineStaff, loadOrderAttention]);

  const reloadCurrentFloor = useCallback(
    (options = {}) => {
      loadData(
        selectedFloorIdRef.current ||
        readStoredFloorId() ||
        readUrlFloorId() ||
        undefined,
        options,
      );
    },
    [loadData],
  );

  const reloadCurrentFloorRef = React.useRef(reloadCurrentFloor);
  reloadCurrentFloorRef.current = reloadCurrentFloor;

  const reloadDebounceRef = React.useRef(null);
  const scheduleSilentFloorReload = useCallback(() => {
    if (reloadDebounceRef.current) {
      clearTimeout(reloadDebounceRef.current);
    }
    reloadDebounceRef.current = setTimeout(() => {
      reloadCurrentFloorRef.current({ silent: true });
    }, 150);
  }, []);

  useEffect(() => {
    const stored = readUrlFloorId() || readStoredFloorId();
    if (stored) {
      selectedFloorIdRef.current = stored;
      setSelectedFloorId(stored);
    }
    loadData(stored || undefined);

    const handleReconnect = () => {
      scheduleSilentFloorReload();
    };

    window.addEventListener("socket:reconnect", handleReconnect);
    const onlineTimer = setInterval(loadOnlineStaff, 30000);

    return () => {
      window.removeEventListener("socket:reconnect", handleReconnect);
      clearInterval(onlineTimer);
      if (reloadDebounceRef.current) {
        clearTimeout(reloadDebounceRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, []);

  // Socket events: silent floor-only refresh (no spinner, no /auth/me /employees)
  useEffect(() => {
    if (!socket) return;

    const onFloorEvent = () => {
      scheduleSilentFloorReload();
    };

    const onOrderAttention = () => {
      loadOrderAttention();
      scheduleSilentFloorReload();
    };

    socket.on("table:assigned", onFloorEvent);
    socket.on("table:updated", onFloorEvent);
    socket.on("table:released", onFloorEvent);
    socket.on("table:transferred", onFloorEvent);
    socket.on("order:created", onOrderAttention);
    socket.on("order:updated", onOrderAttention);
    socket.on("payment:completed", onOrderAttention);
    socket.on("reservation:created", onOrderAttention);
    socket.on("reservation:updated", onOrderAttention);
    socket.on("NEW_PRINT_JOB", () => {
      toast.message("New print job queued", {
        description: "Open Print Jobs to preview / test.",
      });
    });

    return () => {
      socket.off("table:assigned", onFloorEvent);
      socket.off("table:updated", onFloorEvent);
      socket.off("table:released", onFloorEvent);
      socket.off("table:transferred", onFloorEvent);
      socket.off("order:created", onOrderAttention);
      socket.off("order:updated", onOrderAttention);
      socket.off("payment:completed", onOrderAttention);
      socket.off("reservation:created", onOrderAttention);
      socket.off("reservation:updated", onOrderAttention);
      socket.off("NEW_PRINT_JOB");
    };
  }, [socket, scheduleSilentFloorReload, loadOrderAttention]);

  useEffect(() => {
    if (socket && selectedFloorId) {
      socket.emit("join", `floor:${selectedFloorId}`);
    }
  }, [socket, selectedFloorId]);

  const handleSelectFloor = (floorId) => {
    const nextId = String(floorId || "");
    if (!nextId || nextId === String(selectedFloorIdRef.current || "")) return;
    selectedFloorIdRef.current = nextId;
    setSelectedFloorId(nextId);
    storeFloorId(nextId);
    router.replace(`/floor?floor=${encodeURIComponent(nextId)}`, {
      scroll: false,
    });
    loadData(nextId);
  };

  // Helper: get the current employee's MongoDB _id as a string for reliable comparison
  const currentUserId =
    currentUser?._id?.toString() || currentUser?.id?.toString() || null;

  const primarySessionTableId = resolveDocumentId(
    selectedTable?.session?.tableId || selectedTable?.session?.primaryTable,
  );
  const activePrimaryTableId =
    primarySessionTableId || resolveDocumentId(selectedTable?.id);

  const sumSeatsForTables = (tableIds) => {
    const idSet = new Set((tableIds || []).map((id) => String(id)));
    return (floorData.tables || []).reduce((sum, table) => {
      if (!idSet.has(String(table.id))) return sum;
      return sum + (Number(table.seats) || 0);
    }, 0);
  };

  const combinedSeatTotal = sumSeatsForTables([
    activePrimaryTableId,
    ...selectedLinkedTableIds,
  ]);

  const openReconfigure = () => {
    const linked = (selectedTable?.session?.linkedTableIds || []).map(String);
    setSelectedLinkedTableIds(linked);
    const seatTotal =
      sumSeatsForTables([primarySessionTableId, ...linked]) ||
      selectedTable?.seats ||
      4;
    setEffectiveSeatCount(
      selectedTable?.session?.effectiveSeatCount &&
        selectedTable.session.effectiveSeatCount > seatTotal
        ? selectedTable.session.effectiveSeatCount
        : seatTotal,
    );
    setActionView("RECONFIGURE");
  };

  const toggleLinkedTable = (tableId, extraIds = []) => {
    const idsToToggle = [String(tableId), ...extraIds.map(String)];
    setSelectedLinkedTableIds((prev) => {
      const next = new Set(prev.map(String));
      const shouldSelect = idsToToggle.some((id) => !next.has(id));
      idsToToggle.forEach((id) => {
        if (id === String(activePrimaryTableId || "")) return;
        if (shouldSelect) next.add(id);
        else next.delete(id);
      });
      const selected = [...next];
      setEffectiveSeatCount(
        sumSeatsForTables([activePrimaryTableId, ...selected]) || 1,
      );
      return selected;
    });
  };

  const buildCombineGroups = (primaryId, ownerId) => {
    const available = [];
    const mine = [];
    if (!primaryId) return { available, mine };
    for (const table of floorData.tables || []) {
      const tableId = String(table.id);
      if (tableId === String(primaryId)) continue;
      const session = findSessionForTable(floorData.sessions, tableId);
      if (!session) {
        available.push(table);
        continue;
      }
      const isThisSession =
        selectedTable?.session &&
        String(session.id) === String(selectedTable.session.id);
      const isMine = session.assignedEmployeeId === ownerId;
      if (isThisSession || isMine) {
        mine.push(table);
      }
    }
    return { available, mine };
  };

  const reconfigureGroups = actionView === "RECONFIGURE"
    ? buildCombineGroups(
      primarySessionTableId,
      selectedTable?.session?.assignedEmployeeId || currentUserId,
    )
    : { available: [], mine: [] };

  const startSessionGroups = showStartSession
    ? buildCombineGroups(resolveDocumentId(selectedTable?.id), currentUserId)
    : { available: [], mine: [] };

  const renderCombineTableRows = (groups) => {
    const renderRow = (table) => {
      const tableId = String(table.id);
      const checked = selectedLinkedTableIds.includes(tableId);
      const session = findSessionForTable(floorData.sessions, tableId);
      const isThisSession =
        selectedTable?.session &&
        String(session?.id) === String(selectedTable.session.id);
      const siblingIds = isThisSession
        ? []
        : [session?.tableId, ...(session?.linkedTableIds || [])].filter(
          (id) => id && String(id) !== String(activePrimaryTableId || ""),
        );
      return (
        <button
          key={tableId}
          type="button"
          onClick={() => toggleLinkedTable(tableId, siblingIds)}
          className={`w-full h-12 px-3 rounded-lg border-2 flex items-center gap-3 text-left ${checked
            ? "border-primary/60 bg-primary-soft"
            : "border-border bg-surface-muted"
            }`}
        >
          <span
            className={`grid place-content-center h-4 w-4 rounded-sm border shrink-0 ${checked
              ? "bg-primary border-primary text-white"
              : "border-border bg-surface"
              }`}
          >
            {checked ? <Check className="h-3 w-3" /> : null}
          </span>
          <span className="font-bold text-foreground">
            Table {table.tableNumber}
          </span>
          <span className="ml-auto text-xs font-semibold text-muted-foreground">
            {table.seats} seats
            {session?.hasActiveOrder ? " · order" : ""}
          </span>
        </button>
      );
    };

    if (!groups.available.length && !groups.mine.length) {
      return (
        <p className="text-center text-sm text-muted-foreground py-3">
          No other tables on this floor can be combined right now.
        </p>
      );
    }

    return (
      <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-4 pr-1">
        {groups.available.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Available
            </p>
            {groups.available.map(renderRow)}
          </div>
        )}
        {groups.mine.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Your tables
            </p>
            {groups.mine.map(renderRow)}
          </div>
        )}
      </div>
    );
  };

  const handleTableClick = (table) => {
    const tableSessions = findSessionsForTable(floorData.sessions, table.id);
    const mySession = tableSessions.find(
      (s) => s.assignedEmployeeId === currentUserId,
    );
    const session = mySession || tableSessions[0] || null;
    const isAdmin = isSalesAdminRole(currentUser?.role);
    const isMineSession =
      session && session.assignedEmployeeId === currentUserId;
    const isPaidSession = session && session.status === "PAYMENT_PENDING";
    const freeSeats = Array.isArray(table.freeSeats) ? table.freeSeats : [];
    setSelectedSharedSeats(freeSeats.length > 0 ? [freeSeats[0]] : []);

    if (!session) {
      setSelectedTable(table);
      setSelectedLinkedTableIds([]);
      setGuestCount(1);
      setShowStartSession(true);
    } else if (isMineSession || isAdmin || isPaidSession) {
      setSelectedTable({ ...table, session, sessions: tableSessions });
      setActionView("MAIN");
      setShowTableActions(true);
    } else {
      setSelectedTable({ ...table, session, sessions: tableSessions });
      setActionView("READONLY");
      setShowTableActions(true);
    }
  };

  const handleStartSharedSession = async () => {
    if (!selectedTable?.id || selectedSharedSeats.length === 0) {
      toast.error("Select at least one empty seat.");
      return;
    }
    try {
      setActionLoading(true);
      const res = await employeeFetch("/api/sales/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTable.id,
          guestCount: selectedSharedSeats.length,
          allowSharedTable: true,
          selectedSeats: selectedSharedSeats,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success("New party seated on empty seat(s)");
        setShowTableActions(false);
        setSelectedTable(null);
        const sessionId =
          json.data?._id?.toString() || json.data?.id?.toString();
        if (sessionId) {
          router.push(`/sales/orders/${sessionId}`);
        } else {
          loadData(selectedFloorIdRef.current);
        }
      } else {
        toast.error(json.message || "Failed to seat new customer");
      }
    } catch {
      toast.error("Network error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartSession = async () => {
    try {
      setActionLoading(true);
      const res = await employeeFetch("/api/sales/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTable.id,
          guestCount: parseInt(guestCount, 10),
          linkedTableIds: selectedLinkedTableIds,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success("Table assigned");
        setShowStartSession(false);
        setSelectedLinkedTableIds([]);
        setSelectedTable(null);
        const sessionId =
          json.data?._id?.toString() || json.data?.id?.toString();
        if (sessionId) {
          router.push(`/sales/orders/${sessionId}`);
        } else {
          loadData(selectedFloorIdRef.current);
        }
      } else {
        toast.error(json.message || "Failed to assign table");
      }
    } catch (err) {
      toast.error("Network error");
    } finally {
      setActionLoading(false);
    }
  };

  const executeAction = async (action, payload = {}) => {
    try {
      setActionLoading(true);
      const res = await employeeFetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: selectedTable.session.id,
          action,
          guestCount: payload?.guestCount,
          effectiveSeatCount: payload?.effectiveSeatCount,
          linkedTableIds: payload?.linkedTableIds,
          notes: payload?.notes,
          newEmployeeId: payload?.newEmployeeId,
          targetTableId: payload?.targetTableId,
          adminOverride: payload?.adminOverride,
          releaseReason: payload?.releaseReason,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message);
        if (action === "TRANSFER") {
          setPendingTransferEmployee(null);
        }
        if (action === "MOVE_TABLE") {
          setSelectedMoveTargetTableId("");
        }
        if (action === "RELEASE") {
          setShowAdminOverride(false);
          setAdminOverrideReason("");
        }
        setShowTableActions(false);
        loadData(selectedFloorIdRef.current);
      } else {
        if (
          json.message &&
          json.message.includes("Cannot release table with unpaid")
        ) {
          if (
            isSalesAdminRole(currentUser?.role) ||
            currentUser?.role === "Manager"
          ) {
            setShowAdminOverride(true);
          } else {
            toast.error("Cannot release table with unpaid orders.");
          }
        } else {
          toast.error(json.message || "Action failed");
        }
      }
    } catch (err) {
      toast.error("Network error");
    } finally {
      setActionLoading(false);
    }
  };

  const activeFloorId = String(selectedFloorId || floorData.activeFloorId || "");
  const activeFloor = floorData.floors.find(
    (f) => String(f.id) === activeFloorId,
  );
  const floorWidth = activeFloor?.width || 1200;
  const floorHeight = activeFloor?.height || 800;
  const tableCount = floorData.tables.length;
  const activeSessionCount = floorData.sessions.length;
  const activeOrderCount = floorData.sessions.filter(
    (s) => s.hasActiveOrder,
  ).length;

  const contentBounds = React.useMemo(() => {
    const tables = floorData.tables || [];
    if (!tables.length) {
      return { width: floorWidth, height: floorHeight, offsetX: 0, offsetY: 0 };
    }
    const pad = 56;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = 0;
    let maxY = 0;
    tables.forEach((t) => {
      minX = Math.min(minX, Number(t.x) || 0);
      minY = Math.min(minY, Number(t.y) || 0);
      maxX = Math.max(maxX, (Number(t.x) || 0) + (Number(t.width) || 80));
      maxY = Math.max(maxY, (Number(t.y) || 0) + (Number(t.height) || 80));
    });

    const clusterW = maxX - minX + pad * 2;
    const clusterH = maxY - minY + pad * 2;

    // Sparse layouts (e.g. a single table) must keep a real floor footprint.
    // Otherwise a tiny crop gets scaled up and one table fills the screen.
    const minW = Math.min(floorWidth, Math.max(640, floorWidth * 0.45));
    const minH = Math.min(floorHeight, Math.max(480, floorHeight * 0.45));
    const width = Math.min(floorWidth, Math.max(clusterW, minW));
    const height = Math.min(floorHeight, Math.max(clusterH, minH));

    const extraX = Math.max(0, width - clusterW);
    const extraY = Math.max(0, height - clusterH);
    const offsetX = Math.max(
      0,
      Math.min(minX - pad - extraX / 2, floorWidth - width),
    );
    const offsetY = Math.max(
      0,
      Math.min(minY - pad - extraY / 2, floorHeight - height),
    );

    return { width, height, offsetX, offsetY };
  }, [floorData.tables, floorWidth, floorHeight]);

  // Fit the table cluster to the viewport (shrink only — never enlarge past design size)
  useEffect(() => {
    const el = floorViewportRef.current;
    if (!el || !contentBounds.width || !contentBounds.height) return;

    const fit = () => {
      const pad = 12;
      const availW = Math.max(el.clientWidth - pad, 200);
      const availH = Math.max(el.clientHeight - pad, 200);
      const next = Math.min(
        availW / contentBounds.width,
        availH / contentBounds.height,
      );
      // Cap at 1 so one/few tables stay at admin-designed size instead of blowing up
      setScale(Math.min(Math.max(next, 0.35), 1));
    };

    fit();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [contentBounds.width, contentBounds.height, floorData.tables.length]);

  if (loading && floorData.tables.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (loadError && floorData.tables.length === 0 && !loading) {
    return (
      <div className="flex h-full items-center justify-center px-4">
        <NetworkErrorPanel
          title="Unable to load floor"
          message={loadError}
          onRetry={() => {
            void loadData(undefined, { silent: false });
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full max-h-full min-h-0 flex-col overflow-hidden">
      {loadError ? (
        <div className="shrink-0 border-b border-destructive/35 bg-destructive-soft px-4 py-2">
          <NetworkErrorPanel
            className="border-0 bg-transparent py-2"
            title="Floor sync issue"
            message={loadError}
            onRetry={() => {
              void loadData(undefined, { silent: false });
            }}
          />
        </div>
      ) : null}
      <header className="shrink-0 border-b border-border bg-surface px-4 sm:px-5 py-2.5 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <SalesNavMenuButton />
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-bold text-foreground tracking-tight">
                Floor Operations
              </h1>
              <p className="text-xs md:text-sm font-medium text-muted-foreground mt-0.5">
                {activeFloor?.name ? `${activeFloor.name} · ` : ""}
                {tableCount} Tables • {activeSessionCount} Active
                {activeOrderCount > 0 ? ` • ${activeOrderCount} with orders` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {floorData.floors.length > 0 && (
              <Select
                value={activeFloorId || undefined}
                onValueChange={handleSelectFloor}
              >
                <SelectTrigger className="h-9 w-[160px] sm:w-[200px] rounded-lg border-border bg-surface text-[13px] font-semibold gap-2">
                  <Layers className="h-4 w-4 shrink-0 text-primary" />
                  <SelectValue placeholder="Select floor" />
                </SelectTrigger>
                <SelectContent>
                  {floorData.floors.map((floor) => (
                    <SelectItem key={String(floor.id)} value={String(floor.id)}>
                      {floor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={floorLoading || loading}
              onClick={() => reloadCurrentFloor()}
              className="h-9 gap-1.5 rounded-lg border-border bg-surface px-3 text-[13px] font-semibold text-foreground hover:bg-surface-muted"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${floorLoading ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
            <Button
              type="button"
              variant={gridMode !== "none" ? "secondary" : "ghost"}
              size="sm"
              onClick={() =>
                setGridMode((prev) =>
                  prev === "lines"
                    ? "dots"
                    : prev === "dots"
                      ? "none"
                      : "lines",
                )
              }
              className={`h-9 px-3 rounded-lg text-[13px] font-semibold ${gridMode !== "none"
                ? "bg-primary shadow-sm text-white hover:bg-primary-hover"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              {gridMode === "lines"
                ? "Lines"
                : gridMode === "dots"
                  ? "Dots"
                  : "Grid Off"}
            </Button>

            {/* Online staff — count + names */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-2 rounded-lg border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  <Users className="h-4 w-4" />
                  <span className="font-semibold tabular-nums">
                    {onlineStaff.count} Online
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-0 bg-surface">
                <div className="border-b border-border px-3 py-2">
                  <p className="text-sm font-semibold text-foreground">
                    Currently logged in
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {onlineStaff.count} staff with an active session
                  </p>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  {onlineStaff.online.length === 0 ? (
                    <p className="px-3 py-4 text-sm text-muted-foreground">
                      No one online right now.
                    </p>
                  ) : (
                    onlineStaff.online.map((emp, idx) => (
                      <div
                        key={emp.id}
                        className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-muted"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 border text-xs font-bold text-emerald-800">
                          {emp.name?.charAt(0)?.toUpperCase() || "?"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">
                            {idx + 1}. {emp.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground uppercase tracking-wide">
                            {emp.role || "Staff"}
                            {emp.employeeId ? ` • ${emp.employeeId}` : ""}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>
            <NotificationBell viewAllHref="/sales/notifications" />
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {floorLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        )}
        <div
          ref={floorViewportRef}
          className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden bg-surface-muted p-2 sm:p-3"
        >
          <div
            className="relative shrink-0"
            style={{
              width: contentBounds.width * scale,
              height: contentBounds.height * scale,
            }}
          >
            <div
              className="absolute top-0 left-0 rounded-xl border border-black bg-surface shadow-sm overflow-hidden"
              style={{
                width: contentBounds.width,
                height: contentBounds.height,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            >
              {gridMode !== "none" && (
                <div
                  className="absolute inset-0 z-0 pointer-events-none"
                  style={{
                    opacity: gridMode === "lines" ? 0.55 : 0.8,
                    backgroundImage:
                      gridMode === "lines"
                        ? "linear-gradient(to right, #9ca3af 1px, transparent 1px), linear-gradient(to bottom, #9ca3af 1px, transparent 1px)"
                        : "radial-gradient(#64748b 2px, transparent 2px)",
                    backgroundSize:
                      gridMode === "lines" ? "40px 40px" : "20px 20px",
                  }}
                />
              )}
              {floorData.tables.map((table) => {
                const tableId = table.id?.toString();
                const tableSessions = findSessionsForTable(
                  floorData.sessions,
                  tableId,
                );
                const session =
                  tableSessions.find(
                    (s) => s.assignedEmployeeId === currentUserId,
                  ) ||
                  tableSessions[0] ||
                  null;
                const isSharedTable = tableSessions.length > 1;
                // Live session ownership — TableSession.assignedEmployee is the source of truth
                const isMine =
                  session && session.assignedEmployeeId === currentUserId;
                const isOther = session && !isMine;
                const hasOrder = Boolean(session?.hasActiveOrder);
                const isCombined = Boolean(session?.linkedTableIds?.length);

                let bgClass =
                  "bg-surface border-border hover:border-border hover:shadow-sm";
                let textClass = "text-foreground";
                let statusLabel = "AVAILABLE";
                let statusClass = "text-muted-foreground";

                if (session?.status === "PAYMENT_PENDING") {
                  bgClass =
                    "bg-emerald-100 border-emerald-400 hover:border-emerald-500";
                  textClass = "text-emerald-950";
                  statusLabel = "PAYMENT";
                  statusClass = "text-emerald-700";
                } else if (isOther) {
                  bgClass = "bg-surface bg-destructive-soft border-destructive-border hover:border-destructive";
                  textClass = "text-foreground";
                  statusLabel = "BOOKED";
                  statusClass = "text-foreground";
                } else if (isMine && isCombined) {
                  bgClass =
                    "bg-violet-100 border-violet-400 hover:border-violet-500";
                  textClass = "text-violet-950";
                  statusLabel = "COMBINED";
                  statusClass = "text-violet-700";
                } else if (isMine && hasOrder) {
                  bgClass =
                    "bg-surface border-border hover:border-primary-border shadow-sm";
                  textClass = "text-foreground";
                  statusLabel = "ORDERING";
                  statusClass = "text-foreground";
                } else if (isMine) {
                  bgClass = "bg-surface border-border hover:border-secondary-border shadow-sm";
                  textClass = "text-foreground";
                  statusLabel = "SERVING";
                  statusClass = "text-foreground";
                }

                const employeeFirst =
                  session?.assignedEmployeeName?.split(" ")[0] || null;

                return (
                  <div
                    key={tableId}
                    onClick={() => handleTableClick(table)}
                    className={`absolute z-10 flex flex-col items-center justify-center border-2 transition-all duration-150 px-2.5 py-2 cursor-pointer ${bgClass} ${table.shape === "round" ? "rounded-full" : "rounded-xl"}`}
                    style={{
                      left:
                        (table.x || 0) -
                        contentBounds.offsetX -
                        (table.width || 80) * 0.1,
                      top:
                        (table.y || 0) -
                        contentBounds.offsetY -
                        (table.height || 80) * 0.1,
                      width: (table.width || 80) * 1.2,
                      height: (table.height || 80) * 1.1,
                      transform: `rotate(${table.rotation}deg)`,
                      boxSizing: "border-box",
                    }}
                  >
                    <div className="flex flex-col items-center justify-center">
                      <span
                        className={`w-full truncate text-center text-lg md:text-[14px] font-bold tracking-tight leading-tight ${textClass}`}
                      >
                        {table.tableNumber}
                      </span>

                      <span
                        className={`mt-1 w-full truncate text-center text-[10px] md:text-md font-bold uppercase tracking-wide leading-none ${statusClass}`}
                      >
                        {isSharedTable
                          ? `${tableSessions.length} PARTIES`
                          : statusLabel}
                      </span>
                      {Array.isArray(table.freeSeats) &&
                        session &&
                        table.freeSeats.length > 0 ? (
                        <span className="mt-0.5 text-[9px] font-bold text-foreground bg-surface border border-primary-border rounded px-1">
                          {table.freeSeats.length} seat{table.freeSeats.length > 1 ? "s" : ""} free
                        </span>
                      ) : null}
                    </div>

                    {session ? (
                      <div className="mt-1.5 flex w-full min-w-0 flex-col items-center gap-0.5">
                        {employeeFirst && (
                          <span
                            className={`w-full truncate text-center text-[10px] font-bold leading-tight ${textClass}`}
                            title={employeeFirst}
                          >
                            {employeeFirst}
                          </span>
                        )}
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Users className={`h-3.5 w-3.5 shrink-0 ${statusClass}`} />
                          <span className={`text-[11px] font-semibold ${statusClass}`}>
                            {(() => {
                              const g = Number(session.guestCount) || 0;
                              const cap = Math.max(
                                Number(session.effectiveSeatCount) || 0,
                                Number(table.seats) || 0,
                              );
                              if (cap > 0 && g > 0 && g !== cap) {
                                return `${g}/${cap} seats`;
                              }
                              return `${g || cap} seats`;
                            })()}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 flex shrink-0 items-center gap-0.5 text-muted-foreground">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-xs font-semibold">
                          {table.seats} seats
                        </span>
                      </div>
                    )}

                    {/* Lock icon for occupied tables owned by other employees */}
                    {isOther && (
                      <div className="absolute -top-1.5 -right-1.5 bg-zinc-700 border-2 border-black rounded-full p-0.5 shadow-sm">
                        <Lock className="h-3 w-3 text-white" />
                      </div>
                    )}

                    {/* Subtle serving indicator for my own active table */}
                    {isMine && (
                      <div
                        className={`absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-black shadow-sm ${isCombined
                          ? "bg-violet-500"
                          : hasOrder
                            ? "bg-primary"
                            : "bg-secondary"
                          }`}
                      />
                    )}
                  </div>
                );
              })}


            </div>
          </div>
        </div>

        <aside className="hidden h-full max-h-full min-h-0 w-[260px] shrink-0 flex-col overflow-hidden border-l border-border bg-surface lg:flex">
          <div className="shrink-0 border-b border-border px-4 py-2.5">
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-foreground">
              Needs attention
            </p>
            <p className="mt-0.5 text-sm font-bold text-foreground">
              Today’s open orders
            </p>
          </div>

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
            {[
              {
                href: "/sales/take-away",
                label: "Take Away",
                count: orderAttention.takeAwayUnpaid,
                Icon: ShoppingBag,
                tone: "border-primary/35 bg-primary-soft text-foreground",
                badge: "bg-primary",
              },
              {
                href: "/sales/staff",
                label: "Staff unpaid",
                count: orderAttention.staffUnpaid,
                Icon: UserRound,
                tone: "border-indigo-200 bg-indigo-50 text-indigo-900",
                badge: "bg-indigo-600",
              },
              {
                href: "/sales/today?tab=ONLINE",
                label: "Online open",
                count: orderAttention.onlineOpen,
                Icon: Globe,
                tone: "border-sky-200 bg-secondary-soft text-sky-900",
                badge: "bg-secondary",
              },
              {
                href: "/sales/upcoming-offers",
                label: "Upcoming Offers",
                count: orderAttention.upcomingOffers,
                Icon: Gift,
                tone: "border-violet-200 bg-violet-50 text-violet-900",
                badge: "bg-violet-600",
              },
              {
                href: "/sales/reservations",
                label: "Table Bookings",
                count: orderAttention.pendingReservations,
                Icon: CalendarDays,
                tone: "border-amber-200 bg-amber-50 text-amber-900",
                badge: "bg-amber-600",
              },
              ...(isDayDiscountManagerRole(currentUser?.role)
                ? [
                  {
                    href: "/sales/day-discount",
                    label: "Day Discount",
                    count: null,
                    Icon: Percent,
                    tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
                    badge: "bg-emerald-600",
                  },
                  {
                    href: "/sales/today-special",
                    label: "Today Special",
                    count: null,
                    Icon: Sparkles,
                    tone: "border-rose-200 bg-rose-50 text-rose-900",
                    badge: "bg-rose-600",
                  },
                ]
                : []),
            ].map((item) => (
              <button
                key={item.href}
                type="button"
                onClick={() => router.push(item.href)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-4 text-left transition-colors hover:brightness-[0.98]",
                  item.tone,
                )}
              >
                <item.Icon className="h-5 w-5 shrink-0 opacity-80" />
                <span className="min-w-0 flex-1 text-xs font-bold">
                  {item.label}
                </span>
                {item.count !== null ? (
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums text-primary",
                      item.count > 0 ? item.badge : "bg-zinc-400",
                    )}
                  >
                    {item.count}
                  </span>
                ) : null}
                <ArrowRight className="h-3.5 w-3.5 opacity-50" />
              </button>
            ))}

            {/* {orderAttention.takeAwayUnpaid +
              orderAttention.staffUnpaid +
              orderAttention.onlineOpen +
              orderAttention.upcomingOffers +
              orderAttention.pendingReservations ===
              0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p className="text-xs font-semibold text-emerald-800">
                  All clear — no unpaid takeaway, staff, open online, upcoming offer, or pending bookings.
                </p>
              </div>
            ) : null} */}
          </div>

          <div className="shrink-0 border-t border-border bg-surface px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
              Table status
            </p>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
              {FLOOR_TABLE_LEGEND.map((item) => (
                <div key={item.label} className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "h-3.5 w-3.5 shrink-0 rounded-sm border",
                      item.className,
                    )}
                  />
                  <span className="truncate text-[11px] font-semibold text-muted-foreground">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Start Session Modal */}
      <Dialog open={showStartSession} onOpenChange={setShowStartSession}>
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
              Table {selectedTable?.tableNumber}
            </DialogTitle>
            <p className="text-sm font-medium text-muted-foreground">
              {activeFloor?.name ? `${activeFloor.name} · ` : ""}
              {selectedTable?.seats}-seat table
            </p>
          </DialogHeader>
          <div className="space-y-5 py-2">
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block text-center mb-4">
                Number of Guests
              </label>
              <div className="flex items-center gap-4">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-12 w-12 rounded-full border-2 border-border"
                  onClick={() => setGuestCount(Math.max(1, guestCount - 1))}
                >
                  -
                </Button>
                <div className="flex-1 text-center text-4xl font-black text-foreground">
                  {guestCount}
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-12 w-12 rounded-full border-2 border-border"
                  onClick={() => setGuestCount(guestCount + 1)}
                >
                  +
                </Button>
              </div>
            </div>

            {/* <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-center">
                Combine tables
              </p>
              <p className="text-xs text-muted-foreground text-center">
                Optional. Select extra empty tables or your booked tables for
                this one party.
              </p>
              {renderCombineTableRows(startSessionGroups)}
            </div> */}

            <p className="text-center text-sm font-semibold text-muted-foreground">
              {guestCount} guest{guestCount === 1 ? "" : "s"} · {combinedSeatTotal || selectedTable?.seats || 0} combined seats
              {guestCount > (combinedSeatTotal || selectedTable?.seats || 0)
                ? " · party is larger than seats"
                : ""}
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowStartSession(false)}
              className="h-12 font-bold"
            >
              Cancel
            </Button>
            <Button
              onClick={handleStartSession}
              disabled={actionLoading}
              className="h-12 bg-secondary font-bold text-white hover:bg-secondary-hover"
            >
              {actionLoading ? (
                <span className="flex items-center">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Seating Guests ...
                </span>
              ) : (
                "Seat Guests"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Table Actions Modal */}
      <Dialog
        open={showTableActions}
        onOpenChange={(open) => {
          setShowTableActions(open);
          if (!open) setPendingTransferEmployee(null);
        }}
      >
        <DialogContent className="sm:max-w-[440px] max-h-[98vh] overflow-y-auto p-4 sm:p-5 gap-3">
          <DialogHeader className="space-y-0">
            {/* Back button: only for sub-views of MAIN, never for READONLY (would allow escalating to full action menu) */}
            {actionView !== "MAIN" && actionView !== "READONLY" && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute left-3 top-3 h-8 w-8"
                onClick={() => {
                  if (actionView === "TRANSFER_CONFIRM") {
                    setPendingTransferEmployee(null);
                    setActionView("TRANSFER");
                    return;
                  }
                  if (actionView === "MOVE_TABLE") {
                    setSelectedMoveTargetTableId("");
                    setActionView("MAIN");
                    return;
                  }
                  setActionView("MAIN");
                }}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )}
            <DialogTitle className="text-base sm:text-lg font-bold tracking-tight text-foreground text-center px-6">
              {actionView === "MAIN" &&
                formatTableLocation(
                  selectedTable?.session?.tableNumbers ||
                  selectedTable?.tableNumber,
                  activeFloor?.name,
                )}
              {actionView === "READONLY" &&
                formatTableLocation(
                  selectedTable?.session?.tableNumbers ||
                  selectedTable?.tableNumber,
                  activeFloor?.name,
                )}
              {actionView === "GUESTS" && "Adjust Guests"}
              {actionView === "TRANSFER" && "Transfer Table"}
              {actionView === "TRANSFER_CONFIRM" && "Confirm Transfer"}
              {actionView === "MOVE_TABLE" && "Move Table Order"}
              {actionView === "RECONFIGURE" && "Temporary Table Setup"}
            </DialogTitle>
          </DialogHeader>

          <div className="">
            {Array.isArray(selectedTable?.sessions) &&
              selectedTable.sessions.length > 1 &&
              (actionView === "MAIN" || actionView === "READONLY") ? (
              <div className="mb-2 rounded-lg border border-border bg-surface-muted p-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Parties at this table ({selectedTable.sessions.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedTable.sessions.map((s, idx) => {
                    const isSelected = String(s.id) === String(selectedTable?.session?.id);
                    const seatLabel = Array.isArray(s.occupiedSeats) && s.occupiedSeats.length > 0
                      ? `Seats ${s.occupiedSeats.join(",")}`
                      : `${s.guestCount || 1}G`;
                    return (
                      <button
                        key={String(s.id)}
                        type="button"
                        onClick={() => {
                          const canManage =
                            s.assignedEmployeeId === currentUserId ||
                            isSalesAdminRole(currentUser?.role) ||
                            s.status === "PAYMENT_PENDING";
                          setSelectedTable((prev) => ({ ...prev, session: s }));
                          setActionView(canManage ? "MAIN" : "READONLY");
                        }}
                        className={`px-4 py-2 rounded-md text-[11px] font-bold border transition-colors ${isSelected
                            ? "bg-primary text-primary-foreground border-primary-border"
                            : "bg-outline text-outline-foreground border-outline-border hover:bg-outline-hover"
                          }`}
                      >
                        Party {idx + 1} · {s.orderNumber ? `#${s.orderNumber}` : "New"} ({seatLabel})
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {actionView === "MAIN" && (
              <div className="flex flex-col gap-2">
                <div className="text-center mb-1 space-y-0.5">
                  <p className="text-xs font-bold text-foreground">
                    {selectedTable?.session?.guestCount} guests in party •{" "}
                    {selectedTable?.session?.effectiveSeatCount ||
                      selectedTable?.seats}{" "}
                    combined seats
                  </p>
                  <p className="text-xs font-semibold text-muted-foreground">
                    Assigned to{" "}
                    <span className="font-bold text-foreground">
                      {selectedTable?.session?.assignedEmployeeName}
                    </span>{" "}
                    • Open{" "}
                    {Math.floor(
                      (new Date() -
                        new Date(selectedTable?.session?.openedAt)) /
                      60000,
                    )}{" "}
                    min
                  </p>
                </div>

                <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold text-outline-foreground border border-outline-border bg-outline hover:bg-outline-hover"
                  onClick={() =>
                    router.push(`/sales/orders/${selectedTable?.session?.id}`)
                  }
                >
                  <CheckCircle2 className="mr-2.5 h-4 w-4 text-muted-foreground" />
                  Continue Order
                </Button>

                <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold text-outline-foreground border border-outline-border bg-outline hover:bg-outline-hover"
                  onClick={() => {
                    setGuestCount(selectedTable?.session?.guestCount || 1);
                    setActionView("GUESTS");
                  }}
                >
                  <Users className="mr-2.5 h-4 w-4 text-muted-foreground" />
                  Adjust Empty Avaiable Seats
                </Button>

                

                <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold text-outline-foreground border border-outline-border bg-outline hover:bg-outline-hover"
                  onClick={() => setActionView("TRANSFER")}
                >
                  <UserPlus className="mr-2.5 h-4 w-4 text-muted-foreground" />
                  Table Order Shift (Staff TO Staff)
                </Button>

                <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold text-outline-foreground border border-outline-border bg-outline hover:bg-outline-hover"
                  onClick={() => {
                    setSelectedMoveTargetTableId("");
                    setActionView("MOVE_TABLE");
                  }}
                >
                  <ArrowRightLeft className="mr-2.5 h-4 w-4 text-muted-foreground" />
                  Move Table Order
                </Button>

                {/* <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold text-outline-foreground border border-outline-border bg-outline hover:bg-outline-hover"
                  onClick={openReconfigure}
                >
                  <Settings2 className="mr-2.5 h-4 w-4 text-muted-foreground" />
                  Temporary Table Setup
                </Button> */}

                <Button
                  variant="outline"
                  className="h-10 sm:h-11 justify-start px-4 text-sm font-bold border border-destructive/30 bg-destructive-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
                  onClick={() => executeAction("RELEASE")}
                  disabled={actionLoading}
                >
                  {actionLoading ? (
                    <Loader2 className="mr-2.5 h-4 w-4 animate-spin" />
                  ) : (
                    <AlertCircle className="mr-2.5 h-4 w-4" />
                  )}
                  Release Table
                </Button>

                {Array.isArray(selectedTable?.freeSeats) &&
                  selectedTable.freeSeats.length > 0 ? (
                  <div className="mt-1 rounded-xl border border-border bg-primary p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary-foreground">
                        Empty Seats Available ({selectedTable.freeSeats.length})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedTable.freeSeats.map((seatNo) => {
                        const checked = selectedSharedSeats.includes(seatNo);
                        return (
                          <button
                            key={seatNo}
                            type="button"
                            onClick={() =>
                              setSelectedSharedSeats((prev) =>
                                prev.includes(seatNo)
                                  ? prev.filter((s) => s !== seatNo)
                                  : [...prev, seatNo].sort((a, b) => a - b),
                              )
                            }
                            className={`px-3 py-2 rounded-lg text-[11px] font-bold border transition-colors ${checked
                                ? "bg-success text-success-foreground border-success-border"
                                : "bg-surface text-emerald-900 border-emerald-200 hover:bg-emerald-100"
                              }`}
                          >
                            Seat {seatNo}
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      type="button"
                      onClick={handleStartSharedSession}
                      disabled={actionLoading || selectedSharedSeats.length === 0}
                      className="w-full h-9 sm:h-10 text-xs sm:text-sm font-bold bg-primary hover:bg-success-hover text-success-foreground border border-success-border"
                    >
                      <UserPlus className="mr-2 h-4 w-4" />
                      Seat New Customer (Separate Order)
                    </Button>
                  </div>
                ) : null}
              </div>
            )}

            {actionView === "READONLY" && (
              <div className="flex flex-col gap-2.5">
                <div className="text-center mb-1 space-y-0.5">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {activeFloor?.name || "Floor"}
                  </p>
                  <p className="text-xs font-bold text-foreground">
                    {selectedTable?.session?.guestCount} Guests • Assigned to{" "}
                    {selectedTable?.session?.assignedEmployeeName}
                  </p>
                  {selectedTable?.session?.hasActiveOrder && (
                    <p className="text-xs font-bold text-secondary">
                      Order in progress
                    </p>
                  )}
                </div>

                <div className="p-3 bg-surface-muted rounded-lg border border-border text-center">
                  <p className="text-xs font-medium text-muted-foreground">
                    This table is currently being served by{" "}
                    {selectedTable?.session?.assignedEmployeeName}.
                  </p>
                </div>

                {isSalesAdminRole(currentUser?.role) && (
                  <Button
                    variant="outline"
                    className="h-10 mt-1 text-sm font-bold text-outline-foreground border border-outline-border w-full"
                    onClick={() => setActionView("MAIN")}
                  >
                    Admin Override Actions
                  </Button>
                )}

                {Array.isArray(selectedTable?.freeSeats) &&
                  selectedTable.freeSeats.length > 0 ? (
                  <div className="mt-1 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-2">
                    <span className="block text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Empty Seats Available ({selectedTable.freeSeats.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedTable.freeSeats.map((seatNo) => {
                        const checked = selectedSharedSeats.includes(seatNo);
                        return (
                          <button
                            key={seatNo}
                            type="button"
                            onClick={() =>
                              setSelectedSharedSeats((prev) =>
                                prev.includes(seatNo)
                                  ? prev.filter((s) => s !== seatNo)
                                  : [...prev, seatNo].sort((a, b) => a - b),
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${checked
                                ? "bg-success text-success-foreground border-success-border"
                                : "bg-surface text-emerald-900 border-emerald-200 hover:bg-emerald-100"
                              }`}
                          >
                            Seat {seatNo}
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      type="button"
                      onClick={handleStartSharedSession}
                      disabled={actionLoading || selectedSharedSeats.length === 0}
                      className="w-full h-9 sm:h-10 text-xs sm:text-sm font-bold bg-success hover:bg-success-hover text-success-foreground border border-success-border"
                    >
                      <UserPlus className="mr-2 h-4 w-4" />
                      Seat New Customer (Separate Order)
                    </Button>
                  </div>
                ) : null}
              </div>
            )}

            {actionView === "GUESTS" && (
              <div className="flex flex-col gap-4 py-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-center block">
                    Guests
                  </label>
                  <div className="flex items-center gap-4 px-4">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() => setGuestCount(Math.max(1, guestCount - 1))}
                    >
                      -
                    </Button>
                    <div className="flex-1 text-center text-3xl font-black text-foreground">
                      {guestCount}
                    </div>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() => setGuestCount(guestCount + 1)}
                    >
                      +
                    </Button>
                  </div>
                  <p className="text-center text-xs text-muted-foreground pt-1">
                    Party size for this one check. Combined table seats:{" "}
                    {selectedTable?.session?.effectiveSeatCount ||
                      selectedTable?.seats ||
                      "—"}
                    . This table has {selectedTable?.seats || "—"} chairs.
                  </p>
                </div>
                <Button
                  onClick={() =>
                    executeAction("UPDATE_GUESTS", {
                      guestCount: parseInt(guestCount, 10),
                    })
                  }
                  disabled={actionLoading}
                  className="h-10 font-bold w-full"
                >
                  Save Guests
                </Button>
              </div>
            )}

            {actionView === "TRANSFER_CONFIRM" && pendingTransferEmployee && (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-xs sm:text-sm font-semibold text-muted-foreground text-center">
                  Transfer{" "}
                  <span className="text-foreground">
                    {formatTableLocation(
                      selectedTable?.session?.tableNumbers ||
                      selectedTable?.tableNumber,
                      activeFloor?.name,
                    )}
                  </span>{" "}
                  to{" "}
                  <span className="text-foreground">
                    {pendingTransferEmployee.name}
                  </span>
                  ?
                </p>
                <div className="rounded-xl border border-border bg-surface-muted px-3 py-2.5 space-y-1.5">
                  <p className="text-xs sm:text-sm font-semibold text-foreground">
                    They can continue the order and collect payment.
                  </p>
                  {selectedTable?.session?.hasActiveOrder ? (
                    <p className="text-xs sm:text-sm font-bold text-foreground">
                      Order credit and tips stay with{" "}
                      {selectedTable.session.orderTakerName ||
                        selectedTable.session.assignedEmployeeName ||
                        "the employee who took this order"}
                      .
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm font-bold text-foreground">
                      Credit and tips will go to whoever takes the order at this
                      table.
                    </p>
                  )}
                </div>
                <div className="flex gap-2.5 pt-1">
                  <Button
                    variant="outline"
                    disabled={actionLoading}
                    onClick={() => {
                      setPendingTransferEmployee(null);
                      setActionView("TRANSFER");
                    }}
                    className="flex-1 h-10 font-bold border-outline-border text-outline-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    disabled={actionLoading}
                    onClick={() =>
                      executeAction("TRANSFER", {
                        newEmployeeId: pendingTransferEmployee.id,
                      })
                    }
                    className="flex-1 h-10 font-bold bg-primary hover:bg-primary-hover text-primary-foreground"
                  >
                    {actionLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Transfer table"
                    )}
                  </Button>
                </div>
              </div>
            )}

            {actionView === "TRANSFER" && (() => {
              const onlineIds = new Set(
                (onlineStaff.online || []).map((e) =>
                  String(e.id || e._id || ""),
                ),
              );
              const transferCandidates = activeEmployees.filter((emp) => {
                const id = String(emp.id || emp._id || "");
                return id && id !== String(currentUserId) && onlineIds.has(id);
              });
              return (
                <div className="flex flex-col gap-2 py-1 max-h-64 overflow-y-auto custom-scrollbar pr-1.5">
                  {transferCandidates.length === 0 ? (
                    <p className="text-center text-xs text-muted-foreground py-6">
                      No other online employees available.
                    </p>
                  ) : (
                    transferCandidates.map((emp) => (
                      <Button
                        key={emp.id}
                        variant="outline"
                        className="h-11 justify-start px-3 font-bold text-foreground"
                        onClick={() => {
                          setPendingTransferEmployee(emp);
                          setActionView("TRANSFER_CONFIRM");
                        }}
                        disabled={actionLoading}
                      >
                        <div className="w-7 h-7 rounded-full bg-surface-muted flex items-center justify-center mr-2.5 border border-border">
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ backgroundColor: emp.color || "#ccc" }}
                          ></span>
                        </div>
                        <div className="flex flex-col items-start leading-tight">
                          <span className="text-sm">{emp.name}</span>
                          <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                            {emp.role}
                          </span>
                        </div>
                      </Button>
                    ))
                  )}
                </div>
              );
            })()}

            {actionView === "MOVE_TABLE" && (() => {
              const sourceTableId = String(
                selectedTable?.id || selectedTable?.session?.tableId || "",
              );
              const sourceSessionSeats = Array.isArray(
                selectedTable?.session?.occupiedSeats,
              )
                ? selectedTable.session.occupiedSeats
                : [];
              const sourceMinSeats = Math.max(
                1,
                sourceSessionSeats.length ||
                  Number(selectedTable?.session?.guestCount) ||
                  1,
              );
              const candidateTables = (floorData.tables || []).filter((t) => {
                const tblId = String(t.id || t._id || "");
                if (!tblId || tblId === sourceTableId) return false;
                const tblSessions = findSessionsForTable(
                  floorData.sessions,
                  tblId,
                );
                const freeSeats = Array.isArray(t.freeSeats)
                  ? t.freeSeats
                  : tblSessions.length === 0
                    ? Array.from(
                        { length: Math.max(1, Number(t.seats) || 1) },
                        (_, i) => i + 1,
                      )
                    : [];
                const isReserved =
                  String(t.status || "").toLowerCase() === "reserved";
                if (tblSessions.length === 0 && !isReserved) return true;
                return freeSeats.length > 0;
              });
              const chosenTarget = candidateTables.find(
                (t) => String(t.id || t._id) === selectedMoveTargetTableId,
              );
              const chosenFreeCount = chosenTarget
                ? Array.isArray(chosenTarget.freeSeats)
                  ? chosenTarget.freeSeats.length
                  : Number(chosenTarget.seats) || 0
                : 0;
              const chosenSessions = chosenTarget
                ? findSessionsForTable(
                    floorData.sessions,
                    String(chosenTarget.id || chosenTarget._id),
                  )
                : [];
              const hasEnoughSeats =
                !chosenTarget ||
                chosenSessions.length === 0 ||
                chosenFreeCount >= sourceMinSeats;

              return (
                <div className="flex flex-col gap-3 py-1">
                  <p className="text-xs text-muted-foreground text-center">
                    Move this order to an available table or a table with empty
                    seats. Seat-wise items stay on their seats and the old table
                    is released automatically.
                  </p>
                  {candidateTables.length === 0 ? (
                    <p className="text-center text-xs text-muted-foreground py-6">
                      No empty tables or tables with free seats available on
                      this floor.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                      {candidateTables.map((t) => {
                        const tblId = String(t.id || t._id);
                        const tblSessions = findSessionsForTable(
                          floorData.sessions,
                          tblId,
                        );
                        const freeSeats = Array.isArray(t.freeSeats)
                          ? t.freeSeats
                          : tblSessions.length === 0
                            ? Array.from(
                                { length: Math.max(1, Number(t.seats) || 1) },
                                (_, i) => i + 1,
                              )
                            : [];
                        const isSelected = selectedMoveTargetTableId === tblId;
                        const isReserved =
                          String(t.status || "").toLowerCase() === "reserved";
                        const canFit =
                          tblSessions.length === 0 ||
                          freeSeats.length >= sourceMinSeats;
                        return (
                          <button
                            key={tblId}
                            type="button"
                            disabled={!canFit}
                            onClick={() => setSelectedMoveTargetTableId(tblId)}
                            className={`p-2.5 rounded-lg border text-left transition-colors ${
                              isSelected
                                ? "border-indigo-600 bg-indigo-50"
                                : canFit
                                  ? "border-border bg-surface hover:bg-surface-muted"
                                  : "border-border bg-surface-muted/60 opacity-60 cursor-not-allowed"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-sm font-black text-foreground truncate">
                                {t.tableNumber}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  tblSessions.length === 0 && !isReserved
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {tblSessions.length === 0 && !isReserved
                                  ? "Empty"
                                  : isReserved
                                    ? "Reserved"
                                    : `${tblSessions.length} Open`}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-muted-foreground mt-1">
                              {freeSeats.length} of {t.seats} seats free
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1 h-10 font-bold"
                      onClick={() => {
                        setSelectedMoveTargetTableId("");
                        setActionView("MAIN");
                      }}
                      disabled={actionLoading}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      className="flex-1 h-10 font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                      disabled={
                        actionLoading ||
                        !selectedMoveTargetTableId ||
                        !hasEnoughSeats
                      }
                      onClick={() =>
                        executeAction("MOVE_TABLE", {
                          targetTableId: selectedMoveTargetTableId,
                        })
                      }
                    >
                      {actionLoading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Confirm Move
                    </Button>
                  </div>
                </div>
              );
            })()}

            {actionView === "RECONFIGURE" && (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-xs text-muted-foreground text-center">
                  Combine empty tables or your booked tables into this session
                  for one order. Seat count is temporary and does not change the
                  admin floor plan.
                </p>

                {primarySessionTableId && (
                  <div className="rounded-lg border border-primary/35 bg-primary-soft px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground">
                      Primary table
                    </p>
                    <p className="text-xs font-bold text-foreground mt-0.5">
                      Table{" "}
                      {(floorData.tables || []).find(
                        (table) => String(table.id) === String(primarySessionTableId),
                      )?.tableNumber || selectedTable?.tableNumber}{" "}
                      ·{" "}
                      {(floorData.tables || []).find(
                        (table) => String(table.id) === String(primarySessionTableId),
                      )?.seats || selectedTable?.seats || "—"}{" "}
                      seats · locked
                    </p>
                  </div>
                )}

                {renderCombineTableRows(reconfigureGroups)}

                <p className="text-center text-xs font-semibold text-muted-foreground">
                  Combined seats: {combinedSeatTotal || selectedTable?.seats || 0}
                  {selectedTable?.session?.guestCount
                    ? ` · ${selectedTable.session.guestCount} guests in party`
                    : ""}
                </p>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-center block">
                    Extra chairs (optional)
                  </label>
                  <p className="text-[11px] text-muted-foreground text-center">
                    Defaults to combined table seats. Raise only if you add extra
                    chairs. This is not the guest count.
                  </p>
                  <div className="flex items-center gap-4 px-4">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() =>
                        setEffectiveSeatCount(
                          Math.max(1, effectiveSeatCount - 1),
                        )
                      }
                    >
                      -
                    </Button>
                    <div className="flex-1 text-center text-3xl font-black text-foreground">
                      {effectiveSeatCount}
                    </div>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() =>
                        setEffectiveSeatCount(effectiveSeatCount + 1)
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
                <Button
                  onClick={() =>
                    executeAction("RECONFIGURE", {
                      effectiveSeatCount,
                      linkedTableIds: selectedLinkedTableIds,
                    })
                  }
                  disabled={actionLoading}
                  className="h-10 font-bold w-full"
                >
                  Confirm Table Setup
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Admin Override Dialog */}
      <Dialog open={showAdminOverride} onOpenChange={setShowAdminOverride}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight text-destructive">
              Admin Override Required
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm font-semibold text-muted-foreground">
              There are unpaid orders on this table. To forcefully release it,
              please provide a reason.
            </p>
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Reason for Release
              </label>
              <Textarea
                placeholder="e.g. Guest walked out, Comped by Manager..."
                value={adminOverrideReason}
                onChange={(e) => setAdminOverrideReason(e.target.value)}
                className="w-full min-h-[100px] border-border"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowAdminOverride(false);
                setAdminOverrideReason("");
              }}
              className="font-bold border-border"
            >
              Cancel
            </Button>
            <Button
              onClick={() =>
                executeAction("RELEASE", {
                  adminOverride: true,
                  releaseReason: adminOverrideReason,
                })
              }
              disabled={actionLoading || adminOverrideReason.trim().length < 3}
              className="bg-destructive hover:bg-destructive-hover text-white font-bold"
            >
              {actionLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                "Force Release"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prior Day Carryover Alert Dialog */}
      <Dialog
        open={Boolean(floorData?.priorDayCarryover?.hasCarryover && !priorDayModalDismissed)}
        onOpenChange={(open) => {
          if (!open) setPriorDayModalDismissed(true);
        }}
      >
        <DialogContent className="sm:max-w-[550px] p-0 overflow-hidden border-amber-200">
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-4 text-white">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-6 w-6 text-white shrink-0" />
              <DialogTitle className="text-lg font-bold text-white tracking-tight">
                Pending Items From Previous Day
              </DialogTitle>
            </div>
            <p className="mt-1 text-xs text-amber-100 font-medium">
              There are unsettled orders or tables left open from a previous day. Please review or release them before today&apos;s service.
            </p>
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-6 space-y-4">
            {/* Pending Orders Section */}
            {floorData?.priorDayCarryover?.orders?.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <ShoppingBag className="h-4 w-4 text-amber-600" />
                    Pending Orders ({floorData.priorDayCarryover.pendingOrderCount})
                  </span>
                </div>
                <div className="divide-y divide-amber-200/60 max-h-40 overflow-y-auto">
                  {floorData.priorDayCarryover.orders.map((o) => (
                    <div key={o.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-foreground">#{o.orderNumber}</span>
                        <span className="text-muted-foreground ml-1.5">· {o.tableNo}</span>
                        {o.partyName && <span className="text-muted-foreground ml-1">({o.partyName})</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] bg-surface border-amber-300 text-amber-800">
                          {o.status}
                        </Badge>
                        <span className="font-bold text-foreground">
                          ${Number(o.totalAmount || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Occupied / Booked Tables Section */}
            {floorData?.priorDayCarryover?.sessions?.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-900 flex items-center gap-1.5">
                    <UtensilsCrossed className="h-4 w-4 text-rose-600" />
                    Occupied Floor Tables ({floorData.priorDayCarryover.openSessionCount})
                  </span>
                </div>
                <div className="divide-y divide-rose-200/60 max-h-36 overflow-y-auto">
                  {floorData.priorDayCarryover.sessions.map((s) => (
                    <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-foreground">Table {s.tableNumber}</span>
                        <span className="text-muted-foreground ml-1.5">· {s.floorName}</span>
                      </div>
                      <span className="text-muted-foreground text-[11px]">
                        Server: {s.assignedEmployeeName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="border-t border-border bg-surface-muted px-6 py-3.5 flex flex-wrap gap-2 sm:justify-between items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPriorDayModalDismissed(true)}
              className="text-xs font-bold text-muted-foreground"
            >
              Dismiss
            </Button>
            <div className="flex items-center gap-2">
              {floorData?.priorDayCarryover?.sessions?.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    if (isReleasingPriorTables) return;
                    setIsReleasingPriorTables(true);
                    try {
                      const res = await employeeFetch("/api/sales/sessions", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "RELEASE_PRIOR_DAY" }),
                      });
                      const data = await res.json();
                      if (res.ok && data.success) {
                        toast.success(data.message || "Floor tables released successfully");
                        reloadCurrentFloor();
                      } else {
                        toast.error(data.message || "Failed to release floor tables");
                      }
                    } catch {
                      toast.error("Failed to release floor tables");
                    } finally {
                      setIsReleasingPriorTables(false);
                    }
                  }}
                  disabled={isReleasingPriorTables}
                  className="bg-surface border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs"
                >
                  {isReleasingPriorTables ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Release Floor Tables
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => router.push("/sales/today")}
                className="bg-primary hover:bg-primary-hover text-white font-bold text-xs"
              >
                <ShoppingBag className="mr-1.5 h-3.5 w-3.5" />
                Go to Orders
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
