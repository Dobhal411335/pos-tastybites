"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeSubOptions } from "@/utils/productChoices";

export const DEFAULT_DRESSING_SUB_SECTION = {
  name: "",
  price: "",
  subOptions: ["", "", "", ""],
};

export const DEFAULT_DRESSING_GROUP = {
  name: "",
  maxSelect: "",
  options: [{ ...DEFAULT_DRESSING_SUB_SECTION, subOptions: ["", "", "", ""] }],
};

function toFormSubSection(entry) {
  if (!entry || typeof entry !== "object") {
    return { name: "", price: "", subOptions: [""] };
  }
  const name = String(entry.name || "");
  const rawPrice = entry.price;
  const priceNum = Number(rawPrice);
  const price =
    rawPrice === "" ||
    rawPrice == null ||
    !Number.isFinite(priceNum) ||
    priceNum <= 0
      ? ""
      : String(priceNum);
  const subOptions =
    Array.isArray(entry.subOptions) && entry.subOptions.length > 0
      ? entry.subOptions.map((s) => String(s ?? ""))
      : [""];
  return { name, price, subOptions };
}

export function normalizeDressingOptionsForForm(dressingOptions) {
  if (!Array.isArray(dressingOptions) || dressingOptions.length === 0) {
    return [];
  }
  return dressingOptions.map((group) => {
    const rawMax = Number(group?.maxSelect);
    const maxSelect =
      Number.isFinite(rawMax) && rawMax > 0 ? String(Math.floor(rawMax)) : "";
    const options =
      Array.isArray(group?.options) && group.options.length > 0
        ? group.options.map(toFormSubSection)
        : [{ name: "", price: "", subOptions: ["", "", "", ""] }];
    return {
      name: String(group?.name || ""),
      maxSelect,
      options,
    };
  });
}

export function serializeDressingOptions(dressingOptions) {
  return (Array.isArray(dressingOptions) ? dressingOptions : [])
    .map((group) => {
      const name = String(group?.name || "").trim();
      const rawMax = Math.floor(Number(group?.maxSelect) || 0);
      const maxSelect = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 0;
      const options = (Array.isArray(group?.options) ? group.options : [])
        .map((opt) => {
          const optName = String(opt?.name || "").trim();
          const priceNum = Math.round((Number(opt?.price) || 0) * 100) / 100;
          const subOptions = normalizeSubOptions(opt?.subOptions);
          if (!optName || subOptions.length === 0) return null;
          return {
            name: optName,
            price: priceNum > 0 ? priceNum : 0,
            subOptions,
          };
        })
        .filter(Boolean);
      if (!name || options.length === 0) return null;
      return { name, maxSelect, options };
    })
    .filter(Boolean);
}

export default function DressingOptionsEditor({
  dressingOptions = [],
  onChange,
  className = "",
}) {
  const groups = Array.isArray(dressingOptions) ? dressingOptions : [];

  const updateGroups = (nextGroups) => {
    onChange(nextGroups);
  };

  return (
    <div className={`space-y-4 pt-4 border-t border-zinc-100 ${className}`}>
      <label className="text-[13px] font-semibold text-zinc-900 block">
        Dressing Options
      </label>
      {groups.length === 0 && (
        <p className="text-[12px] text-zinc-500">
          No dressing options. Add one to let staff pick multiple dressings for
          this variant (shown on KOT only).
        </p>
      )}
      {groups.map((group, groupIndex) => {
        const options = Array.isArray(group.options) ? group.options : [];
        return (
          <div
            key={`dressing-group-${groupIndex}`}
            className="space-y-3 border border-zinc-200 rounded-lg p-3 bg-white"
          >
            <div className="flex items-center justify-between gap-3">
              <label className="text-[12px] font-semibold text-zinc-700">
                Dressing Option
              </label>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  updateGroups(groups.filter((_, i) => i !== groupIndex));
                }}
                className="h-8 px-2 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                aria-label="Delete dressing option"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                <span className="text-[12px] font-semibold">Delete</span>
              </Button>
            </div>

            {/* Main heading | max select count */}
            <div className="flex items-center rounded-md border border-zinc-900 bg-white overflow-hidden h-10 focus-within:ring-1 focus-within:ring-zinc-900">
              <Input
                type="text"
                placeholder="e.g. Dressing Options"
                value={group.name}
                onChange={(e) => {
                  const next = [...groups];
                  next[groupIndex] = { ...next[groupIndex], name: e.target.value };
                  updateGroups(next);
                }}
                className="h-full border-0 shadow-none focus-visible:ring-0 text-[14px] px-4 flex-1 min-w-0 rounded-none"
              />
              <span className="h-5 w-px bg-zinc-400 shrink-0" />
              <Input
                type="number"
                min="0"
                step="1"
                placeholder="Max"
                value={group.maxSelect ?? ""}
                onChange={(e) => {
                  const next = [...groups];
                  next[groupIndex] = {
                    ...next[groupIndex],
                    maxSelect: e.target.value,
                  };
                  updateGroups(next);
                }}
                className="h-full w-24 border-0 shadow-none focus-visible:ring-0 text-[14px] px-3 shrink-0 rounded-none"
                title="Maximum selections allowed in POS (0 or blank = unlimited)"
                aria-label="Maximum selections allowed"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[12px] font-semibold text-zinc-700 block">
                Add Option :
              </label>
              <div className="space-y-2.5">
                {options.map((opt, optIndex) => {
                  const formOpt = toFormSubSection(opt);
                  return (
                    <div
                      key={`dressing-opt-${groupIndex}-${optIndex}`}
                      className="space-y-2 rounded-md border border-zinc-200/80 bg-zinc-50/50 p-2.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="text"
                          placeholder="e.g. Select Any Three"
                          value={formOpt.name}
                          onChange={(e) => {
                            const next = [...groups];
                            const nextOptions = [...options].map(toFormSubSection);
                            nextOptions[optIndex] = {
                              ...nextOptions[optIndex],
                              name: e.target.value,
                            };
                            next[groupIndex] = {
                              ...next[groupIndex],
                              options: nextOptions,
                            };
                            updateGroups(next);
                          }}
                          className="h-9 text-[13px] bg-white rounded-md px-3 flex-1 min-w-0"
                        />
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Price"
                          value={formOpt.price}
                          onChange={(e) => {
                            const next = [...groups];
                            const nextOptions = [...options].map(toFormSubSection);
                            nextOptions[optIndex] = {
                              ...nextOptions[optIndex],
                              price: e.target.value,
                            };
                            next[groupIndex] = {
                              ...next[groupIndex],
                              options: nextOptions,
                            };
                            updateGroups(next);
                          }}
                          className="h-9 w-24 text-[13px] bg-white rounded-md px-2 shrink-0"
                          title="Optional flat price for this sub-section"
                          aria-label="Optional sub-section price"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            const next = [...groups];
                            const nextOptions = [...options].map(toFormSubSection);
                            nextOptions[optIndex] = {
                              ...nextOptions[optIndex],
                              subOptions: [
                                ...(nextOptions[optIndex].subOptions || []),
                                "",
                              ],
                            };
                            next[groupIndex] = {
                              ...next[groupIndex],
                              options: nextOptions,
                            };
                            updateGroups(next);
                          }}
                          className="h-9 w-9 p-0 shrink-0 text-zinc-700 hover:text-orange-600 hover:border-orange-300"
                          title="Add sub option"
                          aria-label="Add sub option"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                        {options.length > 1 && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              const next = [...groups];
                              const nextOptions = [...options];
                              nextOptions.splice(optIndex, 1);
                              next[groupIndex] = {
                                ...next[groupIndex],
                                options: nextOptions,
                              };
                              updateGroups(next);
                            }}
                            className="h-9 w-9 p-0 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                            aria-label="Delete sub-section"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>

                      <div className="pl-4 space-y-1.5 border-l-2 border-zinc-200 ml-2">
                        {formOpt.subOptions.map((subOpt, subOptIndex) => (
                          <div
                            key={`dressing-subopt-${groupIndex}-${optIndex}-${subOptIndex}`}
                            className="flex items-center gap-1.5"
                          >
                            <Input
                              type="text"
                              placeholder={`Dressing ${subOptIndex + 1}`}
                              value={subOpt}
                              onChange={(e) => {
                                const next = [...groups];
                                const nextOptions = [...options].map(
                                  toFormSubSection,
                                );
                                const nextSubOptions = [
                                  ...(nextOptions[optIndex].subOptions || []),
                                ];
                                nextSubOptions[subOptIndex] = e.target.value;
                                nextOptions[optIndex] = {
                                  ...nextOptions[optIndex],
                                  subOptions: nextSubOptions,
                                };
                                next[groupIndex] = {
                                  ...next[groupIndex],
                                  options: nextOptions,
                                };
                                updateGroups(next);
                              }}
                              className="h-8 text-[12px] bg-white rounded-md px-2.5 flex-1 min-w-0"
                            />
                            {formOpt.subOptions.length > 1 && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  const next = [...groups];
                                  const nextOptions = [...options].map(
                                    toFormSubSection,
                                  );
                                  const nextSubOptions = [
                                    ...(nextOptions[optIndex].subOptions || []),
                                  ];
                                  nextSubOptions.splice(subOptIndex, 1);
                                  nextOptions[optIndex] = {
                                    ...nextOptions[optIndex],
                                    subOptions: nextSubOptions,
                                  };
                                  next[groupIndex] = {
                                    ...next[groupIndex],
                                    options: nextOptions,
                                  };
                                  updateGroups(next);
                                }}
                                className="h-8 w-8 p-0 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                aria-label="Delete sub option"
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <span className="text-[12px] font-medium text-zinc-600">
                  Add More Sub-Section
                </span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const next = [...groups];
                    next[groupIndex] = {
                      ...next[groupIndex],
                      options: [
                        ...options,
                        { name: "", price: "", subOptions: ["", "", "", ""] },
                      ],
                    };
                    updateGroups(next);
                  }}
                  className="h-9 w-9 p-0 shrink-0 text-zinc-700"
                  aria-label="Add sub-section"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            updateGroups([
              ...groups,
              {
                name: "",
                maxSelect: "",
                options: [{ name: "", price: "", subOptions: ["", "", "", ""] }],
              },
            ])
          }
          className="h-8 px-3 text-[13px] font-semibold text-zinc-700"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Dressing Option
        </Button>
      </div>
    </div>
  );
}
