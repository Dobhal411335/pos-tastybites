"use client";

import React, { useState, useEffect } from "react";
import { Plus, Trash, Edit, Loader2, Eye, MoreHorizontal, Image as ImageIcon } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { PALETTE } from "@/utils/paletteeColor";
import { Badge } from "@/components/ui/badge";
import DeleteDialog from "@/components/common/DeleteDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
export default function ShortDirectProductsPage() {
  const [heads, setHeads] = useState([]);
  const [productHeads, setProductHeads] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form State
  const [selectedHeadId, setSelectedHeadId] = useState("");
  const [formSections, setFormSections] = useState([]);
  const [isFormSubmitting, setIsFormSubmitting] = useState(false);

  // Modal State
  const [isAddHeadOpen, setIsAddHeadOpen] = useState(false);
  const [isEditHeadOpen, setIsEditHeadOpen] = useState(false);
  const [newHeadName, setNewHeadName] = useState("");
  const [editHeadName, setEditHeadName] = useState("");
  const [isHeadSubmitting, setIsHeadSubmitting] = useState(false);
  const [uploadingHeadImage, setUploadingHeadImage] = useState(false);

  // View Modal State
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewHeadId, setViewHeadId] = useState("");

  // Delete State
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [headToDelete, setHeadToDelete] = useState(null);

  // Order State
  const [orderDrafts, setOrderDrafts] = useState({});
  const [savingOrderId, setSavingOrderId] = useState(null);

  const sortHeadsByOrder = (list) =>
    [...(list || [])].sort((a, b) => {
      const orderA = Number(a?.displayOrder) || 0;
      const orderB = Number(b?.displayOrder) || 0;
      if (orderA > 0 && orderB > 0) return orderA - orderB;
      if (orderA > 0) return -1;
      if (orderB > 0) return 1;
      return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [headsRes, productHeadsRes, catsRes, prodsRes] = await Promise.all([
        fetch("/api/menu/heads").then(res => res.json()),
        fetch("/api/menu/product-heads").then(res => res.json()),
        fetch("/api/menu/categories").then(res => res.json()),
        fetch("/api/menu/products").then(res => res.json())
      ]);

      if (headsRes.success) {
        const sortedHeads = sortHeadsByOrder(headsRes.data);
        setHeads(sortedHeads);
        const drafts = {};
        sortedHeads.forEach((h) => {
          drafts[h._id] = Number(h.displayOrder) > 0 ? String(h.displayOrder) : "";
        });
        setOrderDrafts(drafts);
      }
      if (productHeadsRes.success) setProductHeads(productHeadsRes.data);
      if (catsRes.success) setCategories(catsRes.data);
      if (prodsRes.success) setAllProducts(prodsRes.data);
    } catch (error) {
      toast.error("Failed to fetch data.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateHead = async (e) => {
    e.preventDefault();
    if (!newHeadName.trim()) return toast.error("Head name is required.");
    const maxOrder = heads.reduce(
      (max, h) => Math.max(max, Number(h?.displayOrder) || 0),
      0,
    );
    const nextOrder = maxOrder + 1;
    try {
      setIsHeadSubmitting(true);
      const res = await fetch("/api/menu/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newHeadName.trim(), displayOrder: nextOrder })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Head created successfully!");
        
        setHeads(prev => {
          const exists = prev.find(h => h._id === json.data._id);
          const next = exists ? prev : [...prev, json.data];
          return sortHeadsByOrder(next);
        });
        setOrderDrafts(prev => ({
          ...prev,
          [json.data._id]: Number(json.data.displayOrder) > 0 ? String(json.data.displayOrder) : "",
        }));

        handleSelectHead(json.data._id);
        setIsAddHeadOpen(false);
        setNewHeadName("");
      } else {
        toast.error(json.message);
      }
    } catch (error) {
      toast.error("Failed to create head.");
    } finally {
      setIsHeadSubmitting(false);
    }
  };

  const handleSaveHeadOrder = async (head) => {
    const raw = String(orderDrafts[head._id] ?? "").trim();
    const parsed = raw === "" ? 0 : Math.floor(Number(raw));
    const currentOrder = Number(head.displayOrder) || 0;

    if (!Number.isFinite(parsed) || parsed < 0) {
      setOrderDrafts((prev) => ({
        ...prev,
        [head._id]: currentOrder > 0 ? String(currentOrder) : "",
      }));
      return toast.error("Order must be a valid non-negative number.");
    }

    if (parsed === currentOrder) return;

    try {
      setSavingOrderId(head._id);
      const res = await fetch("/api/menu/heads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id: head._id, displayOrder: parsed }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Head order updated!");
        setHeads((prev) =>
          sortHeadsByOrder(
            prev.map((h) =>
              h._id === head._id ? { ...h, displayOrder: parsed } : h,
            ),
          ),
        );
        setOrderDrafts((prev) => ({
          ...prev,
          [head._id]: parsed > 0 ? String(parsed) : "",
        }));
      } else {
        setOrderDrafts((prev) => ({
          ...prev,
          [head._id]: currentOrder > 0 ? String(currentOrder) : "",
        }));
        toast.error(json.message || "Failed to update order.");
      }
    } catch (error) {
      setOrderDrafts((prev) => ({
        ...prev,
        [head._id]: currentOrder > 0 ? String(currentOrder) : "",
      }));
      toast.error("Failed to update order.");
    } finally {
      setSavingOrderId(null);
    }
  };

  const openEditHeadDialog = () => {
    if (!selectedHeadId) return toast.error("Please select a head first.");
    const head = heads.find((h) => h._id === selectedHeadId);
    if (!head) return toast.error("Selected head not found.");
    setEditHeadName(head.name || "");
    setIsEditHeadOpen(true);
  };

  const handleUpdateHeadName = async (e) => {
    e.preventDefault();
    if (!selectedHeadId) return toast.error("Please select a head first.");
    if (!editHeadName.trim()) return toast.error("Head name is required.");
    try {
      setIsHeadSubmitting(true);
      const res = await fetch("/api/menu/heads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id: selectedHeadId, name: editHeadName.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Head name updated!");
        setHeads((prev) =>
          prev.map((h) =>
            h._id === selectedHeadId ? { ...h, name: editHeadName.trim() } : h,
          ),
        );
        setIsEditHeadOpen(false);
      } else {
        toast.error(json.message);
      }
    } catch (error) {
      toast.error("Failed to update head name.");
    } finally {
      setIsHeadSubmitting(false);
    }
  };

  const handleSelectHead = (headId) => {
    setSelectedHeadId(headId);
    const existingMapping = productHeads.find(ph => (ph.head?._id || ph.head) === headId);
    if (existingMapping) {
      const mappedSections = existingMapping.categories.map((c, idx) => ({
        id: Date.now().toString() + idx,
        categoryId: c.category._id || c.category,
        productIds: c.products || []
      }));
      setFormSections(mappedSections);
    } else {
      setFormSections([]);
    }
  };

  const handleAddSection = () => {
    setFormSections([...formSections, { id: Date.now().toString(), categoryId: "", productIds: [] }]);
  };

  const handleRemoveSection = (id) => {
    setFormSections(formSections.filter(sec => sec.id !== id));
  };

  const handleCategoryChange = (sectionId, categoryId) => {
    setFormSections(formSections.map(sec => 
      sec.id === sectionId ? { ...sec, categoryId, productIds: [] } : sec
    ));
  };

  const handleProductToggle = (sectionId, productId, checked) => {
    setFormSections(formSections.map(sec => {
      if (sec.id === sectionId) {
        const newProductIds = checked 
          ? [...sec.productIds, productId] 
          : sec.productIds.filter(id => id !== productId);
        return { ...sec, productIds: newProductIds };
      }
      return sec;
    }));
  };

  const handleSaveForm = async () => {
    if (!selectedHeadId) return toast.error("Please select a Head first.");
    
    // Construct the payload mapping
    const categoriesPayload = formSections
      .filter(sec => sec.categoryId) // Ensure category is selected
      .map(sec => ({
        category: sec.categoryId,
        products: sec.productIds
      }));

    try {
      setIsFormSubmitting(true);
      const res = await fetch("/api/menu/product-heads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headId: selectedHeadId, categories: categoriesPayload })
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Configuration saved successfully!");
        fetchData(); // Refresh table data
        // Clear form
        setSelectedHeadId("");
        setFormSections([]);
      } else {
        toast.error(json.message);
      }
    } catch (error) {
      toast.error("Failed to save configuration.");
    } finally {
      setIsFormSubmitting(false);
    }
  };

  const handleEditHead = (head) => {
    handleSelectHead(head._id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const confirmDelete = async () => {
    if (!headToDelete) return;
    try {
      // Delete the Head (this could also cascade to productHeads, but we just delete the Head for now)
      const res = await fetch(`/api/menu/heads?id=${headToDelete}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        toast.success("Head deleted successfully.");
        if (selectedHeadId === headToDelete) {
          setSelectedHeadId("");
          setFormSections([]);
        }
        fetchData();
      } else {
        toast.error(json.message);
      }
    } catch (error) {
      toast.error("Failed to delete head.");
    } finally {
      setIsDeleteDialogOpen(false);
      setHeadToDelete(null);
    }
  };

  const selectedHead = heads.find((h) => h._id === selectedHeadId);

  const handleHeadImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!selectedHeadId) {
      toast.error("Please select a head first.");
      e.target.value = "";
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must be less than 5MB.");
      e.target.value = "";
      return;
    }

    setUploadingHeadImage(true);
    const formDataUpload = new FormData();
    formDataUpload.append("file", file);

    const existingKey = selectedHead?.image?.key;
    if (existingKey) {
      try { await fetch(`/api/cloudinary?key=${existingKey}`, { method: "DELETE" }); } catch (err) { }
    }

    try {
      const res = await fetch("/api/cloudinary", {
        method: "POST",
        body: formDataUpload,
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        toast.error("Cloudinary upload failed: " + (data.error || "Unknown error"));
        return;
      }

      const image = { url: data.url, key: data.key || "" };
      const saveRes = await fetch("/api/menu/heads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id: selectedHeadId, image }),
      });
      const saveJson = await saveRes.json();
      if (saveJson.success) {
        toast.success("Head image uploaded!");
        setHeads((prev) =>
          prev.map((h) => (h._id === selectedHeadId ? { ...h, image } : h)),
        );
      } else {
        toast.error(saveJson.message || "Failed to save head image");
      }
    } catch (error) {
      toast.error("Cloudinary upload error: " + error.message);
    } finally {
      setUploadingHeadImage(false);
      e.target.value = "";
    }
  };

  const handleToggleStatus = async (head) => {
    const newStatus = head.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await fetch("/api/menu/heads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id: head._id, status: newStatus })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Status updated to ${newStatus}`);
        setHeads(heads.map(h => h._id === head._id ? { ...h, status: newStatus } : h));
      } else {
        toast.error(json.message);
      }
    } catch (e) {
      toast.error("Failed to update status");
    }
  };

  const activeViewMapping = productHeads.find(ph => (ph.head?._id || ph.head) === viewHeadId);
  const activeViewHead = heads.find(h => h._id === viewHeadId);

  return (
    <div className="flex flex-col p-8 bg-surface-muted min-h-screen">
      <div className="max-w-5xl mx-auto space-y-8 w-full">
        {/* Header */}
        <div>
          <h1 className="text-[32px] font-bold leading-tight" style={{ color: PALETTE.ink }}>Short Direct Products</h1>
          <p className="text-[15px] mt-1" style={{ color: PALETTE.inkMuted }}>Configure menu heads, categories, and specific products.</p>
        </div>

        {/* Form Card */}
        <Card className="px-2">
          <CardHeader>
            <CardTitle className="text-xl">Configuration Form</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Section 1: Head Selection */}
            <div className="flex items-end gap-3 flex-wrap">
              <div className="flex-1 min-w-[200px] space-y-2">
                <label className="text-sm font-semibold">Select Head <span className="text-destructive">*</span></label>
                <Select value={selectedHeadId} onValueChange={handleSelectHead}>
                  <SelectTrigger className="h-11">
                    <SelectValue placeholder="Choose a head..." />
                  </SelectTrigger>
                  <SelectContent>
                    {heads.map(h => (
                      <SelectItem key={h._id} value={h._id}>{h.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 px-3"
                disabled={!selectedHeadId}
                onClick={openEditHeadDialog}
                title="Edit head name"
              >
                <Edit className="w-4 h-4 mr-2" /> Edit Name
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 px-3 text-destructive border-destructive/35 hover:bg-destructive-soft hover:text-red-700"
                disabled={!selectedHeadId}
                onClick={() => {
                  if (!selectedHeadId) return;
                  setHeadToDelete(selectedHeadId);
                  setIsDeleteDialogOpen(true);
                }}
                title="Delete head"
              >
                <Trash className="w-4 h-4 mr-2" /> Delete
              </Button>
              <Dialog open={isAddHeadOpen} onOpenChange={setIsAddHeadOpen}>
                <DialogTrigger asChild>
                  <Button className="h-11 px-4" style={{ backgroundColor: PALETTE.accent, color: "white" }}>
                    <Plus className="w-4 h-4 mr-2" /> Add New Head
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={handleCreateHead}>
                    <DialogHeader>
                      <DialogTitle>Add New Head</DialogTitle>
                      <DialogDescription>Create a new head grouping to assign categories and products.</DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                      <div className="space-y-2">
                        <label className="text-sm font-semibold">Head Name</label>
                        <Input 
                          placeholder="e.g. Lunch Specials" 
                          value={newHeadName} 
                          onChange={(e) => setNewHeadName(e.target.value)} 
                          autoFocus 
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="button" variant="outline" onClick={() => setIsAddHeadOpen(false)}>Cancel</Button>
                      <Button type="submit" disabled={isHeadSubmitting} style={{ backgroundColor: PALETTE.accent, color: "white" }}>
                        {isHeadSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                        Save Head
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <Dialog open={isEditHeadOpen} onOpenChange={setIsEditHeadOpen}>
              <DialogContent>
                <form onSubmit={handleUpdateHeadName}>
                  <DialogHeader>
                    <DialogTitle>Edit Head Name</DialogTitle>
                    <DialogDescription>Update the display name for this head.</DialogDescription>
                  </DialogHeader>
                  <div className="py-4">
                    <div className="space-y-2">
                      <label className="text-sm font-semibold">Head Name</label>
                      <Input
                        placeholder="e.g. Lunch Specials"
                        value={editHeadName}
                        onChange={(e) => setEditHeadName(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setIsEditHeadOpen(false)}>Cancel</Button>
                    <Button type="submit" disabled={isHeadSubmitting} style={{ backgroundColor: PALETTE.accent, color: "white" }}>
                      {isHeadSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                      Update Name
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {selectedHeadId && (
              <div className="space-y-2">
                <label className="text-[14px] font-semibold text-foreground">
                  Head Image
                </label>
                <input
                  type="file"
                  accept="image/*"
                  id="head-image-upload"
                  className="hidden"
                  onChange={handleHeadImageUpload}
                  disabled={uploadingHeadImage}
                />
                <label
                  htmlFor="head-image-upload"
                  className={`w-full flex flex-col items-center justify-center gap-2 border-2 border-dashed border-zinc-300 rounded-lg h-32 hover:border-[#F97316] hover:bg-orange-50/50 transition-colors cursor-pointer group ${uploadingHeadImage ? "opacity-50 pointer-events-none" : ""}`}
                >
                  {uploadingHeadImage ? (
                    <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
                  ) : selectedHead?.image?.url ? (
                    <div className="relative w-full h-full p-1 rounded-md overflow-hidden">
                      <Image
                        width={100}
                        height={150}
                        src={selectedHead.image.url}
                        alt="Head"
                        className="w-full h-full object-contain rounded-md"
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-md">
                        <span className="text-white text-xs font-semibold">Change Image</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="h-10 w-10 rounded-full bg-zinc-100 group-hover:bg-orange-100 flex items-center justify-center transition-colors">
                        <ImageIcon className="h-5 w-5 text-muted-foreground group-hover:text-[#F97316]" />
                      </div>
                      <span className="text-[13px] font-medium text-zinc-600 group-hover:text-zinc-900">
                        Click to upload image
                      </span>
                    </>
                  )}
                </label>
              </div>
            )}

            <hr className="border-border" />

            {/* Section 2: Categories and Products */}
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Categories & Products</h3>
                <Button variant="outline" onClick={handleAddSection} className="h-9">
                  <Plus className="w-4 h-4 mr-2" /> Add Category
                </Button>
              </div>

              {formSections.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground bg-surface-muted rounded-lg border border-dashed border-border">
                  No categories added yet. Click "Add Category" to start.
                </div>
              ) : (
                <div className="space-y-6">
                  {formSections.map((section, index) => {
                    const categoryProducts = allProducts.filter(p => 
                      (p.category?._id || p.category) === section.categoryId
                    );

                    return (
                      <div key={section.id} className="p-5 border border-border rounded-xl bg-surface shadow-sm space-y-4 relative">
                        <div className="absolute top-4 right-4">
                          <Button variant="ghost" size="icon" onClick={() => handleRemoveSection(section.id)} className="text-destructive hover:bg-destructive-soft">
                            <Trash className="w-4 h-4" />
                          </Button>
                        </div>
                        
                        <div className="w-3/4 space-y-2">
                          <label className="text-sm font-semibold">Menu Category {index + 1}</label>
                          <Select value={section.categoryId} onValueChange={(val) => handleCategoryChange(section.id, val)}>
                            <SelectTrigger className="h-10">
                              <SelectValue placeholder="Select a category..." />
                            </SelectTrigger>
                            <SelectContent>
                              {categories.map(c => (
                                <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {section.categoryId && (
                          <div className="space-y-3 pt-2">
                            <label className="text-sm font-semibold text-zinc-700">Select Products</label>
                            {categoryProducts.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                {categoryProducts.map(prod => (
                                  <label 
                                    key={prod._id} 
                                    htmlFor={`prod-${section.id}-${prod._id}`}
                                    className="flex items-center space-x-2 bg-surface-muted p-2 rounded-md border border-zinc-100 cursor-pointer hover:bg-surface-muted transition-colors"
                                  >
                                    <Checkbox 
                                      id={`prod-${section.id}-${prod._id}`} 
                                      checked={section.productIds.includes(prod._id)}
                                      onCheckedChange={(checked) => handleProductToggle(section.id, prod._id, checked)}
                                    />
                                    <span className="text-sm font-medium leading-none flex-1 truncate">
                                      {prod.name}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground italic">No products found in this category.</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </CardContent>
          <CardFooter className="bg-surface-muted border-t border-border py-4 flex justify-end gap-3">
            {selectedHeadId && (
              <Button 
                variant="outline" 
                onClick={() => { setSelectedHeadId(""); setFormSections([]); }}
              >
                Cancel Edit
              </Button>
            )}
            <Button 
              onClick={handleSaveForm} 
              disabled={isFormSubmitting || !selectedHeadId || formSections.length === 0}
              className="px-8" 
              style={{ backgroundColor: PALETTE.accent, color: "white" }}
            >
              {isFormSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Save Configuration
            </Button>
          </CardFooter>
        </Card>

        {/* Saved Data Table */}
        <Card className="px-2">
          <CardHeader>
            <CardTitle className="text-xl">Saved Heads</CardTitle>
          </CardHeader>
          <Table>
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="w-[12%]">Order</TableHead>
                <TableHead className="w-[28%]">Head Name</TableHead>
                <TableHead className="w-[18%]">Categories</TableHead>
                <TableHead className="w-[17%]">Total Products</TableHead>
                <TableHead className="w-[15%]">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-zinc-400" /></TableCell></TableRow>
              ) : heads.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No heads found.</TableCell></TableRow>
              ) : (
                heads.map(head => {
                  const mapping = productHeads.find(ph => (ph.head?._id || ph.head) === head._id);
                  const totalCategories = mapping?.categories?.length || 0;
                  const totalProducts = mapping?.categories?.reduce((sum, cat) => sum + (cat.products?.length || 0), 0) || 0;
                  
                  return (
                    <TableRow key={head._id}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            placeholder="0"
                            value={orderDrafts[head._id] ?? ""}
                            onChange={(e) =>
                              setOrderDrafts((prev) => ({
                                ...prev,
                                [head._id]: e.target.value,
                              }))
                            }
                            onBlur={() => handleSaveHeadOrder(head)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                e.currentTarget.blur();
                              }
                            }}
                            disabled={savingOrderId === head._id}
                            className="h-9 w-20 text-center font-semibold"
                            aria-label={`Order for ${head.name}`}
                          />
                          {savingOrderId === head._id ? (
                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-foreground">{head.name}</TableCell>
                      <TableCell className="text-zinc-600">{totalCategories} categories</TableCell>
                      <TableCell className="text-zinc-600">{totalProducts} products</TableCell>
                      <TableCell>
                        <Button variant="ghost" className="p-0 h-auto hover:bg-transparent" onClick={() => handleToggleStatus(head)}>
                          {head.status === "Active" ? (
                            <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[13px] font-semibold transition-colors cursor-pointer">
                              Active
                            </Badge>
                          ) : (
                            <Badge className="bg-zinc-100 text-zinc-600 hover:bg-zinc-200 border border-border px-2.5 py-1 text-[13px] font-semibold transition-colors cursor-pointer">
                              Inactive
                            </Badge>
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="px-6 text-right">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" className="h-8 w-8 text-zinc-800 hover:text-zinc-900 border cursor-pointer">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40 bg-surface">
                              <DropdownMenuItem 
                                className="text-[14px] font-medium cursor-pointer flex items-center" 
                                onClick={() => {
                                  setTimeout(() => {
                                    setViewHeadId(head._id);
                                    setIsViewModalOpen(true);
                                  }, 150);
                                }}
                              >
                                <Eye className="mr-2 h-4 w-4" /> View
                              </DropdownMenuItem>
                              <DropdownMenuItem 
                                className="text-[14px] font-medium cursor-pointer flex items-center" 
                                onClick={() => { 
                                  setTimeout(() => {
                                    handleEditHead(head);
                                  }, 150);
                                }}
                              >
                                <Edit className="mr-2 h-4 w-4" /> Edit Head
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-[14px] font-medium text-destructive focus:bg-red-50 focus:text-red-700 cursor-pointer flex items-center"
                                onClick={() => { 
                                  setTimeout(() => {
                                    setHeadToDelete(head._id);
                                    setIsDeleteDialogOpen(true);
                                  }, 150);
                                }}
                              >
                                <Trash className="mr-2 h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Dialog open={isViewModalOpen} onOpenChange={setIsViewModalOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">Head Details: {activeViewHead?.name}</DialogTitle>
            <DialogDescription>
              View the configuration of categories and products for this head.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-6">
            {!activeViewMapping || activeViewMapping.categories?.length === 0 ? (
              <p className="text-muted-foreground italic text-center py-4">No categories configured for this head.</p>
            ) : (
              activeViewMapping.categories.map((c, idx) => {
                const catName = c.category?.name || "Unknown Category";
                const catProducts = c.products || [];
                return (
                  <div key={idx} className="space-y-3">
                    <h3 className="font-semibold text-zinc-800 border-b pb-2">{catName}</h3>
                    {catProducts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No products selected.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {catProducts.map((prodId, pIdx) => {
                          const prodObj = allProducts.find(p => p._id === prodId);
                          return (
                            <Badge key={pIdx} variant="secondary" className="bg-zinc-100 text-zinc-700 border-border font-normal">
                              {prodObj ? prodObj.name : "Unknown Product"}
                            </Badge>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsViewModalOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteDialog
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onConfirm={confirmDelete}
        title="Delete Head"
        description="Are you sure you want to delete this head? This action cannot be undone."
      />
    </div>
  );
}
