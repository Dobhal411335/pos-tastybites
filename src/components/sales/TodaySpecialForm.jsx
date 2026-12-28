"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Plus,
  ShieldAlert,
  Trash,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PALETTE } from "@/utils/paletteeColor";
import AddonChoiceOptionsEditor, {
  normalizeAddonChoiceOptionsForForm,
  serializeAddonChoiceOptions,
} from "@/components/menu/AddonChoiceOptionsEditor";
import DressingOptionsEditor, {
  normalizeDressingOptionsForForm,
  serializeDressingOptions,
} from "@/components/menu/DressingOptionsEditor";
import { employeeFetch } from "@/lib/employeeFetch";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getTodayDayContext,
  isDayDiscountManagerRole,
} from "@/lib/orders/dayDiscount";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";

export default function TodaySpecialForm({ mode = "create", specialId = null }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isAuthorized = isDayDiscountManagerRole(user?.role);

  const [loading, setLoading] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);

  // Basic info
  const [name, setName] = useState("");
  const [productCode, setProductCode] = useState("");
  const [status, setStatus] = useState("Active");
  const [description, setDescription] = useState("");
  const [productType, setProductType] = useState("KITCHEN");
  const [preparationStyleLabel, setPreparationStyleLabel] = useState(
    "Style of Preparation",
  );
  const [preparationStyles, setPreparationStyles] = useState([""]);
  const [customData, setCustomData] = useState([]);
  const [choiceOptions, setChoiceOptions] = useState([]);
  const [dressingOptions, setDressingOptions] = useState([]);
  const [maxVariants, setMaxVariants] = useState("0");
  const [displayOrder, setDisplayOrder] = useState("0");

  // Variants & Addons
  const [variants, setVariants] = useState([
    {
      size: "Regular",
      price: "",
      status: true,
      ingredients: [],
      choiceOptions: [],
      dressingOptions: [],
    },
  ]);
  const [addons, setAddons] = useState([]);

  // Tax previews
  const [availableTaxes, setAvailableTaxes] = useState([]);
  const [serviceTax, setServiceTax] = useState(null);

  // Option lists
  const [sizesList, setSizesList] = useState([]);
  const [addonsList, setAddonsList] = useState([]);
  const [ingredientsList, setIngredientsList] = useState([]);

  // Quick-add Modals
  const [isSizeModalOpen, setIsSizeModalOpen] = useState(false);
  const [isAddonModalOpen, setIsAddonModalOpen] = useState(false);
  const [isIngredientModalOpen, setIsIngredientModalOpen] = useState(false);

  const [newSizeName, setNewSizeName] = useState("");
  const [newAddonName, setNewAddonName] = useState("");
  const [newIngredientName, setNewIngredientName] = useState("");

  const fetchSizes = async () => {
    try {
      const res = await employeeFetch("/api/menu/sizes");
      const json = await res.json();
      if (json.success) setSizesList(json.data.map((s) => s.name));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAddons = async () => {
    try {
      const res = await employeeFetch("/api/menu/addons");
      const json = await res.json();
      if (json.success) setAddonsList(json.data.map((a) => a.name));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchIngredients = async () => {
    try {
      const res = await employeeFetch("/api/menu/ingredients");
      const json = await res.json();
      if (json.success) setIngredientsList(json.data.map((i) => i.name));
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (authLoading || !isAuthorized) return;

    const loadAll = async () => {
      try {
        const [taxRes, serviceTaxRes] = await Promise.all([
          employeeFetch("/api/tax"),
          employeeFetch("/api/tax/servicetax?active=1"),
        ]);
        const taxJson = await taxRes.json();
        const serviceTaxJson = await serviceTaxRes.json();
        if (taxJson.success) {
          setAvailableTaxes(
            (taxJson.data || []).filter((t) => t.status === "Active"),
          );
        }
        if (serviceTaxJson.success) {
          const list = Array.isArray(serviceTaxJson.data)
            ? serviceTaxJson.data
            : [];
          setServiceTax(list[0] || null);
        }

        await Promise.all([fetchSizes(), fetchAddons(), fetchIngredients()]);

        if (mode === "edit" && specialId) {
          const res = await employeeFetch(
            `/api/sales/today-special/${specialId}`,
          );
          const json = await res.json();
          if (json.success && json.data) {
            const p = json.data;
            setName(p.name || "");
            setProductCode(p.productCode || "");
            setStatus(p.status === "Inactive" ? "Inactive" : "Active");
            setDescription(p.description || "");
            setProductType(
              p.productType === "BAR"
                ? "BAR"
                : p.productType === "KITCHEN"
                  ? "KITCHEN"
                  : "",
            );
            setMaxVariants(
              String(Number(p.maxVariants) > 0 ? p.maxVariants : 0),
            );
            setDisplayOrder(
              String(Number(p.displayOrder) > 0 ? p.displayOrder : 0),
            );
            setVariants(
              (p.variants || []).map((variant) => ({
                ...variant,
                ingredients: Array.isArray(variant.ingredients)
                  ? variant.ingredients
                  : [],
                choiceOptions: normalizeAddonChoiceOptionsForForm(
                  variant.choiceOptions,
                ),
                dressingOptions: normalizeDressingOptionsForForm(
                  variant.dressingOptions,
                ),
              })),
            );
            setAddons(
              (p.addons || []).map((addon) => ({
                ...addon,
                ingredients: Array.isArray(addon.ingredients)
                  ? addon.ingredients
                  : [],
                choiceOptions: normalizeAddonChoiceOptionsForForm(
                  addon.choiceOptions,
                ),
              })),
            );
            setPreparationStyleLabel(
              p.preparationStyleLabel || "Style of Preparation",
            );
            setPreparationStyles(
              p.preparationStyles?.length ? p.preparationStyles : [""],
            );
            setCustomData(
              p.customData?.length
                ? p.customData.map((group) => ({
                    name: group.name || "",
                    subChoices: group.subChoices?.length
                      ? [...group.subChoices]
                      : ["", ""],
                  }))
                : [],
            );
            setChoiceOptions(
              normalizeAddonChoiceOptionsForForm(p.choiceOptions),
            );
            setDressingOptions(
              normalizeDressingOptionsForForm(p.dressingOptions),
            );
          } else {
            toast.error("Failed to load Today Special details");
            router.push("/sales/today-special");
          }
        }
      } catch (e) {
        toast.error("Failed to load form data");
      } finally {
        setLoading(false);
      }
    };

    loadAll();
  }, [authLoading, isAuthorized, mode, specialId, router]);

  const handleAddSizeSubmit = async (e) => {
    e.preventDefault();
    if (!newSizeName.trim()) {
      toast.error("Please enter a size name.");
      return;
    }
    try {
      const res = await employeeFetch("/api/menu/sizes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSizeName.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Size option created!");
        setNewSizeName("");
        setIsSizeModalOpen(false);
        fetchSizes();
      } else {
        toast.error(json.message);
      }
    } catch {
      toast.error("Failed to create size");
    }
  };

  const handleAddAddonSubmit = async (e) => {
    e.preventDefault();
    if (!newAddonName.trim()) {
      toast.error("Please enter a valid name.");
      return;
    }
    try {
      const res = await employeeFetch("/api/menu/addons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newAddonName.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Addon configured!");
        setNewAddonName("");
        setIsAddonModalOpen(false);
        fetchAddons();
      } else {
        toast.error(json.message);
      }
    } catch {
      toast.error("Failed to create addon");
    }
  };

  const handleAddIngredientSubmit = async (e) => {
    e.preventDefault();
    if (!newIngredientName.trim()) {
      toast.error("Please enter an ingredient name.");
      return;
    }
    try {
      const res = await employeeFetch("/api/menu/ingredients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newIngredientName.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Ingredient created!");
        setNewIngredientName("");
        setIsIngredientModalOpen(false);
        fetchIngredients();
      } else {
        toast.error(json.message);
      }
    } catch {
      toast.error("Failed to create ingredient");
    }
  };

  const addIngredientToVariant = (index, ingName) => {
    const trimmed = String(ingName || "").trim();
    if (!trimmed) return;
    const newVariants = [...variants];
    const current = Array.isArray(newVariants[index].ingredients)
      ? newVariants[index].ingredients
      : [];
    if (current.some((i) => i.toLowerCase() === trimmed.toLowerCase())) return;
    newVariants[index] = {
      ...newVariants[index],
      ingredients: [...current, trimmed],
    };
    setVariants(newVariants);
  };

  const removeIngredientFromVariant = (index, ingName) => {
    const newVariants = [...variants];
    const current = Array.isArray(newVariants[index].ingredients)
      ? newVariants[index].ingredients
      : [];
    newVariants[index] = {
      ...newVariants[index],
      ingredients: current.filter((i) => i !== ingName),
    };
    setVariants(newVariants);
  };

  const handleToggleVariantStatus = (index) => {
    const newVariants = [...variants];
    newVariants[index].status = !newVariants[index].status;
    setVariants(newVariants);
  };

  const handleDeleteVariant = (index) => {
    const newVariants = [...variants];
    newVariants.splice(index, 1);
    setVariants(newVariants);
  };

  const handleToggleAddonStatus = (index) => {
    const newAddons = [...addons];
    newAddons[index].status = !newAddons[index].status;
    setAddons(newAddons);
  };

  const handleDeleteAddon = (index) => {
    const newAddons = [...addons];
    newAddons.splice(index, 1);
    setAddons(newAddons);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Product name is required.");
      return;
    }
    if (!productType || !["KITCHEN", "BAR"].includes(productType)) {
      toast.error(
        "Product type is required. Select Kitchen Item or Bar / Counter.",
      );
      return;
    }

    const validVariants = variants
      .filter((v) => v.size)
      .map((v) => ({
        ...v,
        price: parseFloat(v.price) || 0,
        ingredients: Array.isArray(v.ingredients) ? v.ingredients : [],
        choiceOptions: serializeAddonChoiceOptions(v.choiceOptions),
        dressingOptions: serializeDressingOptions(v.dressingOptions),
      }));

    if (validVariants.length === 0) {
      toast.error("At least one pricing variant with a size is required.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        productCode: productCode.trim(),
        status,
        description,
        productType,
        maxVariants: Math.max(0, Math.floor(Number(maxVariants) || 0)),
        displayOrder: Math.max(0, Math.floor(Number(displayOrder) || 0)),
        taxes: availableTaxes.map((t) => t._id),
        variants: validVariants,
        addons: addons
          .filter((a) => a.name)
          .map((a) => ({
            ...a,
            price: parseFloat(a.price) || 0,
            ingredients: Array.isArray(a.ingredients) ? a.ingredients : [],
            choiceOptions: serializeAddonChoiceOptions(a.choiceOptions),
          })),
        preparationStyleLabel:
          preparationStyleLabel.trim() || "Style of Preparation",
        preparationStyles: preparationStyles.filter((s) => s.trim() !== ""),
        customData: customData
          .map((group) => ({
            name: (group.name || "").trim(),
            subChoices: (group.subChoices || [])
              .map((value) => String(value || "").trim())
              .filter(Boolean),
          }))
          .filter((group) => group.name && group.subChoices.length > 0),
        choiceOptions: serializeAddonChoiceOptions(choiceOptions),
        dressingOptions: serializeDressingOptions(dressingOptions),
      };

      const url =
        mode === "edit" && specialId
          ? `/api/sales/today-special/${specialId}`
          : "/api/sales/today-special";
      const method = mode === "edit" ? "PUT" : "POST";

      const res = await employeeFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(
          mode === "edit"
            ? "Today Special updated successfully!"
            : "Today Special created successfully!",
        );
        router.push("/sales/today-special");
      } else {
        toast.error(json.message || "Failed to save Today Special");
      }
    } catch {
      toast.error("Failed to save Today Special");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div
        className="flex flex-col h-screen overflow-hidden"
        style={{ backgroundColor: PALETTE.canvas }}
      >
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-surface-muted p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-600" />
          <h1 className="text-lg font-bold text-foreground">Access Restricted</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Only Manager Terminal or Admin roles can manage Today Specials.
          </p>
          <Button
            type="button"
            onClick={() => router.push("/sales/floor")}
            className="mt-5"
          >
            Back to Floor
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col min-h-screen"
      style={{ backgroundColor: PALETTE.canvas, color: PALETTE.ink }}
    >
      <div className="flex-1 flex">
        <main className="flex-1 p-6 md:p-8">
          <div className="max-w-300 mx-auto space-y-8">
            {/* Top Header & Back Button */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-4 border-b border-border pb-5">
              <div className="flex items-start gap-3">
                <SalesNavMenuButton className="mt-1" />
                <div>
                  <h1
                    className="text-[28px] md:text-[32px] font-bold leading-tight"
                    style={{ color: PALETTE.ink }}
                  >
                    {mode === "edit"
                      ? "Edit Today Special"
                      : "Create Today Special Product"}
                  </h1>
                  <p
                    className="text-[15px] mt-1"
                    style={{ color: PALETTE.inkMuted }}
                  >
                    Configure pricing, available sizes, addons, and preparation
                    options.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                asChild
                className="h-10 px-4 font-semibold text-[15px] gap-2 hover:bg-surface-muted border-border text-zinc-700"
              >
                <Link href="/sales/today-special">
                  <ArrowLeft className="w-5 h-5" />
                  Back To Today Specials
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Left Column (Main Form Fields) */}
              <div className="lg:col-span-8 space-y-6">
                {/* Basic Info Card */}
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <CardTitle className="text-[18px] font-bold text-foreground">
                      Basic Information
                    </CardTitle>
                    <CardDescription className="text-[14px]">
                      Enter the name, type, and description for this Today
                      Special.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="md:col-span-3 space-y-2">
                        <label className="text-[14px] font-semibold text-foreground">
                          Product Name <span className="text-destructive">*</span>
                        </label>
                        <Input
                          placeholder="e.g. Chef's Special Grilled Salmon"
                          className="h-11 text-[16px] bg-surface"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>
                      <div className="md:col-span-1 space-y-2">
                        <label className="text-[14px] font-semibold text-foreground">
                          Code
                        </label>
                        <Input
                          placeholder="e.g. TS-01"
                          className="h-11 text-[16px] bg-surface"
                          value={productCode}
                          onChange={(e) => setProductCode(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[14px] font-semibold text-foreground">
                          Product Type <span className="text-destructive">*</span>
                        </label>
                        <Select
                          value={productType || undefined}
                          onValueChange={setProductType}
                        >
                          <SelectTrigger className="h-11 text-[16px] bg-surface w-full">
                            <SelectValue placeholder="Select product type" />
                          </SelectTrigger>
                          <SelectContent className="bg-surface">
                            <SelectItem value="KITCHEN">
                              For Kitchen Item
                            </SelectItem>
                            <SelectItem value="BAR">Bar / Counter</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-[12px] text-muted-foreground">
                          Controls whether this item routes to the kitchen KOT
                          or bar/counter ticket.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[14px] font-semibold text-foreground">
                          Status
                        </label>
                        <Select value={status} onValueChange={setStatus}>
                          <SelectTrigger className="h-11 text-[16px] bg-surface w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-surface">
                            <SelectItem value="Active">Active</SelectItem>
                            <SelectItem value="Inactive">Inactive</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[14px] font-semibold text-foreground">
                        Product Description
                      </label>
                      <textarea
                        rows={4}
                        placeholder="Describe the product..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full h-auto bg-surface border border-border rounded-md p-3 text-[16px] focus:outline-none focus:ring-2 focus:ring-[#F97316] focus:border-transparent transition-shadow"
                      />
                    </div>

                    <div className="space-y-3 pt-2">
                      <Input
                        placeholder="Section title (e.g. Style of Preparation)"
                        value={preparationStyleLabel}
                        onChange={(e) =>
                          setPreparationStyleLabel(e.target.value)
                        }
                        className="h-10 text-[14px] font-semibold text-foreground bg-surface border-border"
                      />
                      {preparationStyles.map((style, index) => (
                        <div key={index} className="flex items-center gap-3">
                          <Input
                            placeholder="preparing of dish using different styles, etc"
                            value={style}
                            onChange={(e) => {
                              const newStyles = [...preparationStyles];
                              newStyles[index] = e.target.value;
                              setPreparationStyles(newStyles);
                            }}
                            className="flex-1 h-11 bg-surface border-border"
                          />
                          {index === preparationStyles.length - 1 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                setPreparationStyles([...preparationStyles, ""])
                              }
                              className="h-11 w-11 shrink-0"
                            >
                              <Plus className="h-4 w-4" />
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => {
                                const newStyles = [...preparationStyles];
                                newStyles.splice(index, 1);
                                setPreparationStyles(newStyles);
                              }}
                              className="h-11 w-11 shrink-0 text-destructive hover:text-red-600 hover:bg-destructive-soft border-border"
                            >
                              <Trash className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Custom Data Card */}
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <CardTitle className="text-[18px] font-bold text-foreground">
                      Custom Data
                    </CardTitle>
                    <CardDescription className="text-[14px]">
                      Add a named group and its option names. Customers pick one
                      option (radio).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-6">
                    {customData.length === 0 && (
                      <p className="text-[13px] text-muted-foreground">
                        No custom data groups. Add one for name → options
                        (single select).
                      </p>
                    )}
                    {customData.map((group, groupIndex) => (
                      <div
                        key={`custom-data-group-${groupIndex}`}
                        className="space-y-4 border border-border rounded-xl p-4 bg-surface"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <label className="text-[14px] font-semibold text-foreground">
                            Custom Data
                          </label>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setCustomData(
                                customData.filter((_, i) => i !== groupIndex),
                              );
                            }}
                            className="h-9 px-3 shrink-0 text-destructive hover:text-red-700 hover:bg-destructive-soft"
                            aria-label="Delete custom data group"
                          >
                            <Trash2 className="w-4 h-4 mr-1.5" />
                            Delete
                          </Button>
                        </div>
                        <Input
                          type="text"
                          placeholder="Enter Your Custom Data Name"
                          value={group.name}
                          onChange={(e) => {
                            const next = [...customData];
                            next[groupIndex] = {
                              ...next[groupIndex],
                              name: e.target.value,
                            };
                            setCustomData(next);
                          }}
                          className="h-11 text-[15px] bg-surface rounded-full px-5"
                        />
                        <div className="space-y-3">
                          <label className="text-[14px] font-semibold text-foreground">
                            Options
                          </label>
                          <div className="grid grid-cols-2 gap-3">
                            {(group.subChoices || []).map(
                              (option, optionIndex) => (
                                <div
                                  key={`custom-option-${groupIndex}-${optionIndex}`}
                                  className="flex items-center gap-1.5"
                                >
                                  <Input
                                    type="text"
                                    placeholder="Option name"
                                    value={option}
                                    onChange={(e) => {
                                      const next = [...customData];
                                      const subChoices = [
                                        ...next[groupIndex].subChoices,
                                      ];
                                      subChoices[optionIndex] = e.target.value;
                                      next[groupIndex] = {
                                        ...next[groupIndex],
                                        subChoices,
                                      };
                                      setCustomData(next);
                                    }}
                                    className="h-10 text-[14px] bg-surface rounded-full px-4"
                                  />
                                  {(group.subChoices || []).length > 1 && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      onClick={() => {
                                        const next = [...customData];
                                        const subChoices = [
                                          ...next[groupIndex].subChoices,
                                        ];
                                        subChoices.splice(optionIndex, 1);
                                        next[groupIndex] = {
                                          ...next[groupIndex],
                                          subChoices,
                                        };
                                        setCustomData(next);
                                      }}
                                      className="h-10 w-10 p-0 shrink-0 text-destructive hover:text-red-700 hover:bg-destructive-soft"
                                      aria-label="Delete option"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  )}
                                </div>
                              ),
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-3 pt-1">
                            <span className="text-[13px] font-medium text-zinc-600">
                              Need more option
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                const next = [...customData];
                                next[groupIndex] = {
                                  ...next[groupIndex],
                                  subChoices: [
                                    ...(next[groupIndex].subChoices || []),
                                    "",
                                  ],
                                };
                                setCustomData(next);
                              }}
                              className="h-10 w-10 p-0 shrink-0 text-zinc-700"
                            >
                              <Plus className="w-5 h-5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setCustomData([
                            ...customData,
                            { name: "", subChoices: ["", ""] },
                          ])
                        }
                        className="h-9 px-4 font-semibold text-zinc-700"
                      >
                        <Plus className="w-4 h-4 mr-2" /> Add Custom Data
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Choice Option Card */}
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <CardTitle className="text-[18px] font-bold text-foreground">
                      Choice Option
                    </CardTitle>
                    <CardDescription className="text-[14px]">
                      Add named choice groups and their selectable sub-choices.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6">
                    <AddonChoiceOptionsEditor
                      className="pt-0 border-t-0"
                      choiceOptions={choiceOptions}
                      onChange={setChoiceOptions}
                    />
                  </CardContent>
                </Card>

                {/* Dressing Options Card */}
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <CardTitle className="text-[18px] font-bold text-foreground">
                      Dressing Options
                    </CardTitle>
                    <CardDescription className="text-[14px]">
                      Configure dressing groups, max selections, prices, and sub-options.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6">
                    <DressingOptionsEditor
                      dressingOptions={dressingOptions}
                      onChange={setDressingOptions}
                    />
                  </CardContent>
                </Card>

                {/* Pricing, Size, Addons Card */}
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <CardTitle className="text-[18px] font-bold text-foreground">
                          Pricing & Sizes
                        </CardTitle>
                        <CardDescription className="text-[14px]">
                          Configure pricing variations and link available addons.
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label
                          htmlFor="special-max-variants-input"
                          className="text-[13px] font-semibold text-foreground whitespace-nowrap"
                        >
                          Max Variants
                        </label>
                        <Input
                          id="special-max-variants-input"
                          type="number"
                          min="0"
                          step="1"
                          value={maxVariants}
                          onChange={(e) => setMaxVariants(e.target.value)}
                          placeholder="0"
                          className="h-9 w-20 text-center font-semibold bg-surface"
                          title="Maximum variants selectable at once in Hide Qty mode (0 = unlimited)"
                        />
                        <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                          (0 = unlimited)
                        </span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-6 space-y-6">
                    <div className="space-y-4">
                      {variants.map((variant, index) => (
                        <div
                          key={index}
                          className="border border-zinc-100 p-4 rounded-md bg-zinc-50/50 space-y-4"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                            <div className="space-y-2">
                              <label className="text-[14px] font-semibold text-foreground">
                                Price Amount ($){" "}
                                <span className="text-destructive">*</span>
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="0.00"
                                value={variant.price || ""}
                                onChange={(e) => {
                                  const newVariants = [...variants];
                                  newVariants[index].price = e.target.value;
                                  setVariants(newVariants);
                                }}
                                className="h-11 text-[16px] bg-surface font-medium"
                              />
                            </div>

                            <div className="space-y-2">
                              <label className="text-[14px] font-semibold text-foreground">
                                Size Option
                              </label>
                              <div className="flex gap-2">
                                <Select
                                  value={variant.size || ""}
                                  onValueChange={(val) => {
                                    const newVariants = [...variants];
                                    newVariants[index].size = val;
                                    setVariants(newVariants);
                                  }}
                                >
                                  <SelectTrigger className="h-11 text-[16px] bg-surface flex-1">
                                    <SelectValue placeholder="Select Size" />
                                  </SelectTrigger>
                                  <SelectContent className="bg-surface max-h-60 overflow-y-auto">
                                    {sizesList.map((sz, idx) => (
                                      <SelectItem key={idx} value={sz}>
                                        {sz}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Button
                                  type="button"
                                  onClick={() => setIsSizeModalOpen(true)}
                                  variant="outline"
                                  className="h-11 w-11 p-0 shrink-0 text-zinc-600 hover:text-zinc-900 border-border"
                                >
                                  <Plus className="h-5 w-5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => handleDeleteVariant(index)}
                                  className="h-11 w-11 p-0 shrink-0 text-destructive hover:text-red-700 border-destructive/35 hover:bg-destructive-soft"
                                >
                                  <Trash2 className="h-5 w-5" />
                                </Button>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="text-[14px] font-semibold text-foreground">
                              Ingredients
                            </label>
                            <div className="flex gap-2">
                              <Select
                                key={`variant-ing-${index}-${(variant.ingredients || []).length}`}
                                onValueChange={(val) =>
                                  addIngredientToVariant(index, val)
                                }
                              >
                                <SelectTrigger className="h-11 text-[16px] bg-surface flex-1">
                                  <SelectValue placeholder="Select ingredient" />
                                </SelectTrigger>
                                <SelectContent className="bg-surface max-h-60 overflow-y-auto">
                                  {ingredientsList.map((ing, idx) => (
                                    <SelectItem key={idx} value={ing}>
                                      {ing}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                onClick={() => setIsIngredientModalOpen(true)}
                                variant="outline"
                                className="h-11 w-11 p-0 shrink-0 text-zinc-600 hover:text-zinc-900 border-border"
                              >
                                <Plus className="h-5 w-5" />
                              </Button>
                            </div>
                            {(variant.ingredients || []).length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {(variant.ingredients || []).map((ing) => (
                                  <Badge
                                    key={ing}
                                    className="bg-primary-soft text-orange-800 border border-primary/35 hover:bg-primary-soft pl-2.5 pr-1 py-1 gap-1 font-medium"
                                  >
                                    {ing}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeIngredientFromVariant(index, ing)
                                      }
                                      className="ml-0.5 rounded-full p-0.5 hover:bg-primary-soft"
                                      aria-label={`Remove ${ing}`}
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>

                          <AddonChoiceOptionsEditor
                            choiceOptions={variant.choiceOptions || []}
                            onChange={(nextChoiceOptions) => {
                              const newVariants = [...variants];
                              newVariants[index] = {
                                ...newVariants[index],
                                choiceOptions: nextChoiceOptions,
                              };
                              setVariants(newVariants);
                            }}
                          />

                          <DressingOptionsEditor
                            dressingOptions={variant.dressingOptions || []}
                            onChange={(nextDressingOptions) => {
                              const newVariants = [...variants];
                              newVariants[index] = {
                                ...newVariants[index],
                                dressingOptions: nextDressingOptions,
                              };
                              setVariants(newVariants);
                            }}
                          />
                        </div>
                      ))}
                      <div className="mt-4 flex justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-9"
                          onClick={() =>
                            setVariants([
                              ...variants,
                              {
                                price: "",
                                size: sizesList[0] || "Regular",
                                status: true,
                                ingredients: [],
                                choiceOptions: [],
                              },
                            ])
                          }
                        >
                          Add More Variants
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2 pt-6 border-t border-zinc-100">
                      <div className="space-y-4 pt-6 border-t border-zinc-100">
                        <label className="text-[16px] underline font-semibold text-foreground block">
                          Link Addons
                        </label>
                        {addons.map((addon, index) => (
                          <div
                            key={index}
                            className="border border-zinc-100 p-4 rounded-md bg-zinc-50/50 space-y-4"
                          >
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                              <div className="space-y-2">
                                <label className="text-[13px] font-semibold text-foreground">
                                  Price Amount ($)
                                </label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  placeholder="0.00"
                                  value={addon.price || ""}
                                  onChange={(e) => {
                                    const newAddons = [...addons];
                                    newAddons[index].price = e.target.value;
                                    setAddons(newAddons);
                                  }}
                                  className="h-11 text-[16px] bg-surface"
                                />
                              </div>
                              <div className="space-y-2">
                                <label className="text-[13px] font-semibold text-foreground">
                                  Addon Selection
                                </label>
                                <div className="flex gap-2">
                                  <Select
                                    value={addon.name || ""}
                                    onValueChange={(val) => {
                                      const newAddons = [...addons];
                                      newAddons[index].name = val;
                                      setAddons(newAddons);
                                    }}
                                  >
                                    <SelectTrigger className="h-11 text-[16px] bg-surface flex-1">
                                      <SelectValue placeholder="Select Addon" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-surface max-h-60 overflow-y-auto">
                                      {addonsList.map((ad, idx) => (
                                        <SelectItem key={idx} value={ad}>
                                          {ad}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Button
                                    type="button"
                                    onClick={() => setIsAddonModalOpen(true)}
                                    variant="outline"
                                    className="h-11 w-11 p-0 shrink-0 text-zinc-600 hover:text-zinc-900 border-border"
                                  >
                                    <Plus className="h-5 w-5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleDeleteAddon(index)}
                                    className="h-11 w-11 p-0 shrink-0 text-destructive hover:text-red-700 border-destructive/35 hover:bg-destructive-soft"
                                  >
                                    <Trash2 className="h-5 w-5" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                            <AddonChoiceOptionsEditor
                              choiceOptions={addon.choiceOptions || []}
                              onChange={(nextChoiceOptions) => {
                                const newAddons = [...addons];
                                newAddons[index] = {
                                  ...newAddons[index],
                                  choiceOptions: nextChoiceOptions,
                                };
                                setAddons(newAddons);
                              }}
                            />
                          </div>
                        ))}
                        <div className="flex justify-end mt-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="h-9"
                            onClick={() =>
                              setAddons([
                                ...addons,
                                {
                                  name: addonsList[0] || "",
                                  price: "",
                                  size: "Regular",
                                  status: true,
                                  ingredients: [],
                                  choiceOptions:
                                    normalizeAddonChoiceOptionsForForm([]),
                                },
                              ])
                            }
                          >
                            Add More Addons
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right Column (Sidebar Taxes & Save — NO Image Section) */}
              <div className="lg:col-span-4 space-y-6">
                <Card className="shadow-sm border-border bg-surface overflow-hidden">
                  <CardHeader className="bg-zinc-50/50 border-b border-zinc-100 pb-4">
                    <CardTitle className="text-[18px] font-bold text-foreground">
                      Taxes & Fees
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-6 space-y-6">
                    <div className="space-y-3">
                      <label className="text-[14px] font-semibold text-foreground">
                        Applicable Taxes / Fees
                      </label>
                      {availableTaxes.length > 0 ? (
                        <div className="space-y-4">
                          <div className="p-3 bg-primary-soft border border-orange-100 rounded-md">
                            <p className="text-[13px] text-orange-800 font-medium">
                              {availableTaxes.length} active tax
                              {availableTaxes.length !== 1 ? "es" : ""} will be
                              automatically applied to this Today Special.
                            </p>
                          </div>
                          <div className="grid grid-cols-1 gap-2">
                            {availableTaxes.map((tax) => (
                              <div
                                key={tax._id}
                                className="flex items-center justify-between p-3 rounded-md border border-border bg-surface-muted"
                              >
                                <span className="text-[14px] font-medium text-foreground">
                                  {tax.name}
                                </span>
                                <span className="text-[13px] font-bold text-zinc-600">
                                  {tax.type === "percent" ||
                                  tax.type === "Percent"
                                    ? `${tax.value}%`
                                    : `$${Number(tax.value).toFixed(2)}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="p-4 rounded-md border border-border bg-surface-muted text-center">
                          <p className="text-[13px] text-muted-foreground">
                            No active taxes configured.
                          </p>
                        </div>
                      )}
                    </div>

                    {serviceTax && (
                      <div className="space-y-3">
                        <label className="text-[14px] font-semibold text-foreground">
                          Server Charge
                        </label>
                        <div className="flex items-center justify-between p-3 rounded-md border border-border bg-surface-muted">
                          <span className="text-[14px] font-medium text-foreground">
                            {serviceTax.name || "Server Charge"}
                          </span>
                          <span className="text-[13px] font-bold text-zinc-600">
                            {serviceTax.type === "Percent" ||
                            serviceTax.type === "percent"
                              ? `${Number(serviceTax.value)}%`
                              : `$${Number(serviceTax.value).toFixed(2)}`}
                          </span>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Button
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full h-12 text-[15px] font-bold text-white transition-transform hover:scale-[1.02]"
                  style={{ backgroundColor: PALETTE.accent }}
                >
                  {saving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : mode === "edit" ? (
                    "Save Today Special"
                  ) : (
                    "Create Today Special"
                  )}
                </Button>
              </div>
            </div>

            {/* Overview Tables Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-8">
              <Card className="shadow-sm border-border bg-surface overflow-hidden">
                <CardHeader className="px-6 py-5 border-b border-border">
                  <CardTitle className="text-[16px] font-bold text-foreground">
                    Active Configurations
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-surface-muted">
                      <TableRow>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 w-[40%]">
                          Size
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Price
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Status
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {variants.length > 0 ? (
                        variants.map((det, index) => (
                          <TableRow
                            key={index}
                            className="h-16 hover:bg-surface-muted transition-colors"
                          >
                            <TableCell className="px-6">
                              <div className="flex flex-col">
                                <span className="text-[15px] font-semibold text-foreground">
                                  {det.size}
                                </span>
                                {serializeAddonChoiceOptions(det.choiceOptions)
                                  .length > 0 && (
                                  <span className="text-[11px] text-zinc-400 mt-1">
                                    {
                                      serializeAddonChoiceOptions(
                                        det.choiceOptions,
                                      ).length
                                    }{" "}
                                    choice group(s)
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="px-6 text-center font-bold text-[15px] text-[#F97316]">
                              ${Number(det.price || 0).toFixed(2)}
                            </TableCell>
                            <TableCell className="px-6 text-center">
                              <button
                                type="button"
                                onClick={() => handleToggleVariantStatus(index)}
                                className="cursor-pointer transition-transform hover:scale-105"
                              >
                                {det.status ? (
                                  <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-none px-2.5 py-1 text-[13px] font-semibold">
                                    Active
                                  </Badge>
                                ) : (
                                  <Badge className="bg-zinc-100 text-zinc-600 hover:bg-zinc-200 border-none px-2.5 py-1 text-[13px] font-semibold">
                                    Inactive
                                  </Badge>
                                )}
                              </button>
                            </TableCell>
                            <TableCell className="px-6 text-center">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:text-red-700 hover:bg-destructive-soft"
                                onClick={() => handleDeleteVariant(index)}
                              >
                                <Trash className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="h-24 text-center text-muted-foreground text-[14px]"
                          >
                            No configurations found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card className="shadow-sm border-border bg-surface overflow-hidden">
                <CardHeader className="px-4 py-5 border-b border-border">
                  <CardTitle className="text-[16px] font-bold text-foreground">
                    Active Addons
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-surface-muted">
                      <TableRow>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 w-[40%]">
                          Addon / Size
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Price
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Status
                        </TableHead>
                        <TableHead className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground py-4 px-6 text-center">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {addons.length > 0 ? (
                        addons.map((add, index) => (
                          <TableRow
                            key={index}
                            className="h-16 hover:bg-surface-muted transition-colors"
                          >
                            <TableCell className="px-4">
                              <div className="flex flex-col">
                                <span className="text-[15px] font-semibold text-foreground">
                                  {add.name}
                                </span>
                                <span className="text-[13px] text-muted-foreground mt-0.5">
                                  {add.size}
                                </span>
                                {serializeAddonChoiceOptions(add.choiceOptions)
                                  .length > 0 && (
                                  <span className="text-[11px] text-zinc-400 mt-1">
                                    {
                                      serializeAddonChoiceOptions(
                                        add.choiceOptions,
                                      ).length
                                    }{" "}
                                    choice group(s)
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="px-6 text-center font-bold text-[15px] text-[#F97316]">
                              ${Number(add.price || 0).toFixed(2)}
                            </TableCell>
                            <TableCell className="px-6 text-center">
                              <button
                                type="button"
                                onClick={() => handleToggleAddonStatus(index)}
                                className="cursor-pointer transition-transform hover:scale-105"
                              >
                                {add.status ? (
                                  <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-none px-2.5 py-1 text-[13px] font-semibold">
                                    Active
                                  </Badge>
                                ) : (
                                  <Badge className="bg-zinc-100 text-zinc-600 hover:bg-zinc-200 border-none px-2.5 py-1 text-[13px] font-semibold">
                                    Inactive
                                  </Badge>
                                )}
                              </button>
                            </TableCell>
                            <TableCell className="px-6 text-center">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:text-red-700 hover:bg-destructive-soft"
                                onClick={() => handleDeleteAddon(index)}
                              >
                                <Trash className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="h-24 text-center text-muted-foreground text-[14px]"
                          >
                            No addons found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>

            {/* 1. Create Size Modal */}
            <Dialog open={isSizeModalOpen} onOpenChange={setIsSizeModalOpen}>
              <DialogContent className="sm:max-w-106.25">
                <form onSubmit={handleAddSizeSubmit}>
                  <DialogHeader>
                    <DialogTitle className="text-[22px] font-bold text-foreground">
                      Create Size Option
                    </DialogTitle>
                    <DialogDescription className="text-[15px]">
                      Add a new size that can be used for pricing variants.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="py-6">
                    <div className="space-y-2">
                      <label className="text-[14px] font-semibold text-foreground">
                        Size Name <span className="text-destructive">*</span>
                      </label>
                      <Input
                        autoFocus
                        required
                        placeholder="e.g. Large Patty, Family Size"
                        className="h-11 text-[16px]"
                        value={newSizeName}
                        onChange={(e) => setNewSizeName(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsSizeModalOpen(false)}
                      className="h-11 px-6 font-semibold cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="h-11 px-6 font-semibold cursor-pointer text-white"
                      style={{ backgroundColor: PALETTE.accent }}
                    >
                      Save Size Option
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {/* 2. Create Addon Modal */}
            <Dialog open={isAddonModalOpen} onOpenChange={setIsAddonModalOpen}>
              <DialogContent className="sm:max-w-106.25">
                <form onSubmit={handleAddAddonSubmit}>
                  <DialogHeader>
                    <DialogTitle className="text-[22px] font-bold text-foreground">
                      Create Addon
                    </DialogTitle>
                    <DialogDescription className="text-[15px]">
                      Configure a new supplementary product addon.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2 py-4">
                    <label className="text-[14px] font-semibold text-foreground">
                      Addon Name <span className="text-destructive">*</span>
                    </label>
                    <Input
                      autoFocus
                      required
                      placeholder="e.g. Extra Bacon Strips"
                      className="h-11 text-[16px]"
                      value={newAddonName}
                      onChange={(e) => setNewAddonName(e.target.value)}
                    />
                  </div>
                  <DialogFooter className="pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsAddonModalOpen(false)}
                      className="h-11 px-6 font-semibold cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="h-11 px-6 font-semibold cursor-pointer text-white"
                      style={{ backgroundColor: PALETTE.accent }}
                    >
                      Save Addon
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {/* 3. Create Ingredient Modal */}
            <Dialog
              open={isIngredientModalOpen}
              onOpenChange={setIsIngredientModalOpen}
            >
              <DialogContent className="sm:max-w-106.25">
                <form onSubmit={handleAddIngredientSubmit}>
                  <DialogHeader>
                    <DialogTitle className="text-[22px] font-bold text-foreground">
                      Create Ingredient
                    </DialogTitle>
                    <DialogDescription className="text-[15px]">
                      Add a new ingredient that can be linked to pricing
                      variants and addons.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="py-6">
                    <div className="space-y-2">
                      <label className="text-[14px] font-semibold text-foreground">
                        Ingredient Name <span className="text-destructive">*</span>
                      </label>
                      <Input
                        autoFocus
                        required
                        placeholder="e.g. Lettuce, Cheddar Cheese"
                        className="h-11 text-[16px]"
                        value={newIngredientName}
                        onChange={(e) => setNewIngredientName(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsIngredientModalOpen(false)}
                      className="h-11 px-6 font-semibold cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="h-11 px-6 font-semibold cursor-pointer text-white"
                      style={{ backgroundColor: PALETTE.accent }}
                    >
                      Save Ingredient
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </main>
      </div>
    </div>
  );
}
