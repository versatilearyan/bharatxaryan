/** Kept outside the "use client" module so the server layout can inline it. Same rules as lib/app/theme.ts. */
export const THEME_KEY = "panchayat-theme-v1";
/** "1" while the admin allows the Light theme (Admin > Settings). Remembered so the page head knows before the first paint. */
export const LIGHT_OK_KEY = "panchayat-light-ok-v1";
export const THEME_HEAD_SCRIPT = `(function(){try{var ok=localStorage.getItem("${LIGHT_OK_KEY}")==="1";var c=localStorage.getItem("${THEME_KEY}")||"dark";var l=ok&&(c==="light"||(c==="system"&&matchMedia("(prefers-color-scheme: light)").matches));document.documentElement.setAttribute("data-theme",l?"light":"dark");}catch(e){}})();`;
