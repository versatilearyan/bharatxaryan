/** Countries people can show on their profile (ISO 3166 codes), with the flag and the name in English. */
const CODES =
  "IN PK BD NP LK BT MV AF AE SA QA KW OM BH US GB CA AU NZ IE DE FR IT ES PT NL BE CH AT SE NO DK FI IS PL CZ SK HU RO BG GR TR CY MT HR SI RS BA ME MK AL XK UA BY MD LT LV EE RU GE AM AZ KZ UZ TM KG TJ MN CN JP KR KP TW HK MO SG MY ID TH VN PH KH LA MM BN TL PG FJ SB VU WS TO KI NR TV FM MH PW IR IQ SY JO LB IL PS YE EG LY TN DZ MA SD SS ET ER DJ SO KE UG TZ RW BI CD CG GA CM CF TD NE NG BJ TG GH CI LR SL GN GW SN GM ML BF MR CV ST GQ AO ZM ZW MW MZ MG MU SC KM NA BW ZA LS SZ MX GT BZ SV HN NI CR PA CU JM HT DO BS BB TT AG DM GD KN LC VC BR AR CL PE BO PY UY CO VE EC GY SR LU LI MC SM VA AD".split(" ");

let names: Intl.DisplayNames | null = null;
export function countryName(code: string) {
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** 🇮🇳 from "IN". */
export const flagOf = (code: string) => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "");

let sorted: { code: string; name: string }[] | null = null;
/** India first, then A–Z. */
export function countryList() {
  sorted ??= [{ code: "IN", name: countryName("IN") }, ...CODES.filter((c) => c !== "IN").map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name))];
  return sorted;
}
