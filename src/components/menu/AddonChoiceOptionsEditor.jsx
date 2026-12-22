"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSubChoiceName, normalizeSubOptions } from "@/utils/productChoices";

export const DEFAULT_ADDON_CHOICE_OPTION = { name: "", price: "", subOptions: [] };

export const DEFAULT_ADDON_CHOICE_GROUP = {
  name: "",
  subChoices: [
    { ...DEFAULT_ADDON_CHOICE_OPTION },
    { ...DEFAULT_ADDON_CHOICE_OPTION },
    { ...DEFAULT_ADDON_CHOICE_OPTION },
    { ...DEFAULT_ADDON_CHOICE_OPTION },
  ],
};

function toFormSubChoice(entry) {
  if (entry == null) return { ...DEFAULT_ADDON_CHOICE_OPTION };
  if (typeof entry === "string" || typeof entry === "number") {
    return { name: String(entry), price: "", subOptions: [] };
  }
  const name =
    typeof entry.name === "string"
      ? entry.name
      : typeof entry.label === "string"
        ? entry.label
        : getSubChoiceName(entry);
  const rawPrice = entry?.price;
  const priceNum = Number(rawPrice);
  const price =
    rawPrice === "" || rawPrice == null || !Number.isFinite(priceNum) || priceNum <= 0
      ? ""
      : String(priceNum);
  const subOptions = Array.isArray(entry?.subOptions)
    ? entry.subOptions.map((s) => String(s ?? ""))
    : [];
  return { name, price, subOptions };
}

export function normalizeAddonChoiceOptionsForForm(choiceOptions) {
  if (!Array.isArray(choiceOptions) || choiceOptions.length === 0) {
    return [];
  }
  return choiceOptions.map((group) => ({
    name: group.name || "",
    subChoices: group.subChoices?.length
      ? group.subChoices.map(toFormSubChoice)
      : [
        { ...DEFAULT_ADDON_CHOICE_OPTION },
        { ...DEFAULT_ADDON_CHOICE_OPTION },
        { ...DEFAULT_ADDON_CHOICE_OPTION },
        { ...DEFAULT_ADDON_CHOICE_OPTION },
      ],
  }));
}

export function serializeAddonChoiceOptions(choiceOptions) {
  return (Array.isArray(choiceOptions) ? choiceOptions : [])
    .map((group) => ({
      name: (group.name || "").trim(),
      subChoices: (group.subChoices || [])
        .map((entry) => {
          const name = getSubChoiceName(entry).trim();
          if (!name) return null;
          const priceNum = Math.round((Number(entry?.price) || 0) * 100) / 100;
          const subOptions = normalizeSubOptions(entry?.subOptions);
          return {
            name,
            price: priceNum > 0 ? priceNum : 0,
            ...(subOptions.length > 0 ? { subOptions } : {}),
          };
        })
        .filter(Boolean),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

export default function AddonChoiceOptionsEditor({
  choiceOptions = [],
  onChange,
  className = "",
}) {
  const groups = Array.isArray(choiceOptions) ? choiceOptions : [];

  const updateGroups = (nextGroups) => {
    onChange(nextGroups);
  };

  return (
    <div className={`space-y-4 pt-4 border-t border-zinc-100 ${className}`}>
      <label className="text-[13px] font-semibold text-zinc-900 block">
        Choice Options
      </label>
      {groups.length === 0 && (
        <p className="text-[12px] text-zinc-500">
          No choice groups. Add one to collect extra options for this addon.
        </p>
      )}
      {groups.map((group, groupIndex) => (
        <div
          key={`addon-choice-group-${groupIndex}`}
          className="space-y-3 border border-zinc-200 rounded-lg p-3 bg-white"
        >
          <div className="flex items-center justify-between gap-3">
            <label className="text-[12px] font-semibold text-zinc-700">
              Choice Option
            </label>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                updateGroups(groups.filter((_, i) => i !== groupIndex));
              }}
              className="h-8 px-2 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
              aria-label="Delete choice option"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              <span className="text-[12px] font-semibold">Delete</span>
            </Button>
          </div>
          <Input
            type="text"
            placeholder="Example: Topping Options Name Title"
            value={group.name}
            onChange={(e) => {
              const next = [...groups];
              next[groupIndex] = { ...next[groupIndex], name: e.target.value };
              updateGroups(next);
            }}
            className="h-10 text-[14px] bg-white rounded-md px-4"
          />
          <div className="space-y-2">
            <label className="text-[12px] font-semibold text-zinc-700">
              Add Option :
            </label>
            <div className="grid grid-cols-1 gap-2">
              {(group.subChoices || []).map((option, optionIndex) => {
                const formOpt = toFormSubChoice(option);
                return (
                  <div
                    key={`addon-choice-${groupIndex}-${optionIndex}`}
                    className="space-y-2 rounded-md border border-zinc-200/80 bg-zinc-50/50 p-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="text"
                        placeholder="Type Choice"
                        value={formOpt.name}
                        onChange={(e) => {
                          const next = [...groups];
                          const subChoices = [
                            ...(next[groupIndex].subChoices || []),
                          ].map(toFormSubChoice);
                          subChoices[optionIndex] = {
                            ...subChoices[optionIndex],
                            name: e.target.value,
                          };
                          next[groupIndex] = { ...next[groupIndex], subChoices };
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
                          const subChoices = [
                            ...(next[groupIndex].subChoices || []),
                          ].map(toFormSubChoice);
                          subChoices[optionIndex] = {
                            ...subChoices[optionIndex],
                            price: e.target.value,
                          };
                          next[groupIndex] = { ...next[groupIndex], subChoices };
                          updateGroups(next);
                        }}
                        className="h-9 w-24 text-[13px] bg-white rounded-md px-2 shrink-0"
                        aria-label="Optional choice price"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const next = [...groups];
                          const subChoices = [
                            ...(next[groupIndex].subChoices || []),
                          ].map(toFormSubChoice);
                          subChoices[optionIndex] = {
                            ...subChoices[optionIndex],
                            subOptions: [...(subChoices[optionIndex].subOptions || []), ""],
                          };
                          next[groupIndex] = { ...next[groupIndex], subChoices };
                          updateGroups(next);
                        }}
                        className="h-9 px-2 shrink-0 text-zinc-700 hover:text-orange-600 hover:border-orange-300"
                        title="Add sub option"
                        aria-label="Add sub option"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </Button>
                      {(group.subChoices || []).length > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            const next = [...groups];
                            const subChoices = [
                              ...(next[groupIndex].subChoices || []),
                            ];
                            subChoices.splice(optionIndex, 1);
                            next[groupIndex] = { ...next[groupIndex], subChoices };
                            updateGroups(next);
                          }}
                          className="h-9 w-9 p-0 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                          aria-label="Delete sub choice"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                    {formOpt.subOptions.length > 0 && (
                      <div className="pl-4 space-y-1.5 border-l-2 border-zinc-200 ml-2">
                        {formOpt.subOptions.map((subOpt, subOptIndex) => (
                          <div
                            key={`addon-subopt-${groupIndex}-${optionIndex}-${subOptIndex}`}
                            className="flex items-center gap-1.5"
                          >
                            <Input
                              type="text"
                              placeholder={`Sub option ${subOptIndex + 1} (e.g. Ex 01)`}
                              value={subOpt}
                              onChange={(e) => {
                                const next = [...groups];
                                const subChoices = [
                                  ...(next[groupIndex].subChoices || []),
                                ].map(toFormSubChoice);
                                const nextSubOptions = [
                                  ...(subChoices[optionIndex].subOptions || []),
                                ];
                                nextSubOptions[subOptIndex] = e.target.value;
                                subChoices[optionIndex] = {
                                  ...subChoices[optionIndex],
                                  subOptions: nextSubOptions,
                                };
                                next[groupIndex] = { ...next[groupIndex], subChoices };
                                updateGroups(next);
                              }}
                              className="h-8 text-[12px] bg-white rounded-md px-2.5 flex-1 min-w-0"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                const next = [...groups];
                                const subChoices = [
                                  ...(next[groupIndex].subChoices || []),
                                ].map(toFormSubChoice);
                                const nextSubOptions = [
                                  ...(subChoices[optionIndex].subOptions || []),
                                ];
                                nextSubOptions.splice(subOptIndex, 1);
                                subChoices[optionIndex] = {
                                  ...subChoices[optionIndex],
                                  subOptions: nextSubOptions,
                                };
                                next[groupIndex] = { ...next[groupIndex], subChoices };
                                updateGroups(next);
                              }}
                              className="h-8 w-8 p-0 shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                              aria-label="Delete sub option"
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <span className="text-[12px] font-medium text-zinc-600">
                Need More Choice Option
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const next = [...groups];
                  next[groupIndex] = {
                    ...next[groupIndex],
                    subChoices: [
                      ...(next[groupIndex].subChoices || []),
                      { ...DEFAULT_ADDON_CHOICE_OPTION },
                    ],
                  };
                  updateGroups(next);
                }}
                className="h-9 w-9 p-0 shrink-0 text-zinc-700"
              >
                <Plus className="w-4 h-4" />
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
            updateGroups([
              ...groups,
              {
                name: "",
                subChoices: [
                  { ...DEFAULT_ADDON_CHOICE_OPTION },
                  { ...DEFAULT_ADDON_CHOICE_OPTION },
                  { ...DEFAULT_ADDON_CHOICE_OPTION },
                  { ...DEFAULT_ADDON_CHOICE_OPTION },
                ],
              },
            ])
          }
          className="h-8 px-3 text-[13px] font-semibold text-zinc-700"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Choice Option
        </Button>
      </div>
    </div>
  );
}
