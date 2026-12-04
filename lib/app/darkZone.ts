"use client";

import { createContext, useContext } from "react";

/**
 * True inside places that keep their dark stage in the light theme (voice rooms, game tables).
 * Sheets and popups render through portals, outside that place in the page, so they read this
 * to stay dark too (adding ".dk").
 */
export const DarkZone = createContext(false);
export const useDarkZone = () => useContext(DarkZone);
