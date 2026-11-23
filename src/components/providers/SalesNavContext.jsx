"use client";

import React from "react";

const SalesNavContext = React.createContext({
  openSalesNav: () => {},
});

export function SalesNavProvider({ openSalesNav, children }) {
  const value = React.useMemo(() => ({ openSalesNav }), [openSalesNav]);
  return (
    <SalesNavContext.Provider value={value}>{children}</SalesNavContext.Provider>
  );
}

export function useSalesNav() {
  return React.useContext(SalesNavContext);
}
