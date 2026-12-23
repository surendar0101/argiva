/* ARGIVA admin mocks, rounds 1 and 2. Behaviour and data only; look comes from CSS. All data is made up. */
(function () {
  'use strict';
  var R3 = {}; /* Round 3 (Option 1): filled in by r3.js, inlined before init() */
  var R4 = {}; /* Round 4 (Products list, Prices): filled in by r4.js, inlined after r3b.js */
  var R5 = {}; /* Round 5 (Today, Approvals, Categories, Settings): filled in by r5.js, inlined after r4.js */
  var R6 = {}; /* Round 6 (Preview as customer): filled in by r6.js, inlined after r5.js */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rupee = function (n) { return n == null ? '–' : '₹' + Number(n).toLocaleString('en-IN'); };
  var money = function (n) { return '₹' + Number(n).toLocaleString('en-IN'); };

  /* Icons: Google Material Symbols, Sharp style, weight 300, filled paths (viewBox 0 -960 960 960), Apache 2.0. Source: npm @material-symbols/svg-300, sharp/ folder.
     Keys are our ids; "-fill" variants are used for the active nav and rail item. Inline only: no icon font, no request. */
  var I = {
    'today': 'M140-100v-694.61h131.54v-70h50.38v70h317.69v-70h49.23v70H820V-100H140Zm45.39-45.39h589.22V-555H185.39v409.61Zm0-454.99h589.22v-148.85H185.39v148.85Zm0 0v-148.85 148.85Z',
    'today-fill': 'M140-100v-694.61h131.54v-70h50.38v70h317.69v-70h49.23v70H820V-100H140Zm45.39-45.39h589.22V-555H185.39v409.61Z',
    'products': 'M480-135.77 91.92-601.54 206.15-830h547.7l114.23 228.46L480-135.77ZM356.46-622.69h247.08l-80.77-161.93h-85.54l-80.77 161.93Zm100.85 389.46v-344.08H171.46l285.85 344.08Zm45.38 0 286.23-344.08H502.69v344.08Zm151.69-389.46h150.24l-81.16-161.93H573.23l81.15 161.93Zm-498.61 0H306l80.77-161.93H236.54l-80.77 161.93Z',
    'products-fill': 'M357.23-620.38 460.31-830h39.38l103.08 209.62H357.23ZM460-160 110.23-580H460v420Zm40.38 0v-420h349.39L500.38-160ZM648-620.38 544.92-830h208.93l104.69 209.62H648Zm-546.54 0L206.15-830h208.93L312-620.38H101.46Z',
    'plus': 'M457.31-457.31H220v-45.38h237.31V-740h45.38v237.31H740v45.38H502.69V-220h-45.38v-237.31Z',
    'prices': 'M556.69-140 297.31-409v-56H420q60.08 0 107.31-38.35 47.23-38.34 51.15-110.11H250v-45.39h325.39q-11.85-50.3-55.24-83.03-43.38-32.73-100.15-32.73H250V-820h460v45.39H548.69q28 18.84 47.46 51.38 19.46 32.54 26.08 64.38H710v45.39h-86.54Q619.31-524 560-471.81q-59.31 52.19-140 52.19h-69.31L619.31-140h-62.62Z',
    'prices-fill': 'M556.69-140 297.31-409v-56H420q60.08 0 107.31-38.35 47.23-38.34 51.15-110.11H250v-45.39h325.39q-11.85-50.3-55.24-83.03-43.38-32.73-100.15-32.73H250V-820h460v45.39H548.69q28 18.84 47.46 51.38 19.46 32.54 26.08 64.38H710v45.39h-86.54Q619.31-524 560-471.81q-59.31 52.19-140 52.19h-69.31L619.31-140h-62.62Z',
    'more': 'M225.55-443.54q-15.1 0-25.71-10.75-10.61-10.74-10.61-25.83 0-15.09 10.75-25.72 10.74-10.62 25.83-10.62 15.09 0 25.91 10.75 10.82 10.74 10.82 25.83 0 15.09-10.87 25.72-10.86 10.62-26.12 10.62Zm254.33 0q-15.09 0-25.72-10.75-10.62-10.74-10.62-25.83 0-15.09 10.75-25.72 10.74-10.62 25.83-10.62 15.09 0 25.72 10.75 10.62 10.74 10.62 25.83 0 15.09-10.75 25.72-10.74 10.62-25.83 10.62Zm254.31 0q-15.09 0-25.91-10.75-10.82-10.74-10.82-25.83 0-15.09 10.87-25.72 10.86-10.62 26.12-10.62 15.1 0 25.71 10.75 10.61 10.74 10.61 25.83 0 15.09-10.75 25.72-10.74 10.62-25.83 10.62Z',
    'more-fill': 'M225.55-443.54q-15.1 0-25.71-10.75-10.61-10.74-10.61-25.83 0-15.09 10.75-25.72 10.74-10.62 25.83-10.62 15.09 0 25.91 10.75 10.82 10.74 10.82 25.83 0 15.09-10.87 25.72-10.86 10.62-26.12 10.62Zm254.33 0q-15.09 0-25.72-10.75-10.62-10.74-10.62-25.83 0-15.09 10.75-25.72 10.74-10.62 25.83-10.62 15.09 0 25.72 10.75 10.62 10.74 10.62 25.83 0 15.09-10.75 25.72-10.74 10.62-25.83 10.62Zm254.31 0q-15.09 0-25.91-10.75-10.82-10.74-10.82-25.83 0-15.09 10.87-25.72 10.86-10.62 26.12-10.62 15.1 0 25.71 10.75 10.61 10.74 10.61 25.83 0 15.09-10.75 25.72-10.74 10.62-25.83 10.62Z',
    'search': 'M790.61-137.54 531.08-397.08q-29.85 26.42-69.65 40.71-39.81 14.29-82.28 14.29-101.62 0-172.31-70.57-70.68-70.58-70.68-171 0-100.43 70.57-171 70.58-70.58 171.72-70.58 100.14 0 170.69 70.58 70.55 70.57 70.55 170.86 0 42.17-14.38 81.98-14.39 39.81-41.62 72.12l260.15 258.54-33.23 33.61ZM378.54-387.46q81.7 0 138.74-57.12 57.03-57.11 57.03-139.07 0-81.97-57.03-139.08-57.04-57.12-138.74-57.12-82.39 0-139.69 57.12-57.31 57.11-57.31 139.08 0 81.96 57.31 139.07 57.3 57.12 139.69 57.12Z',
    'help': 'M506.58-269.95q9.27-9.48 9.27-22.57 0-13.1-9.3-22.56-9.29-9.46-22.57-9.46-13.29 0-22.75 9.48-9.46 9.49-9.46 22.58 0 13.09 9.48 22.56 9.49 9.46 22.77 9.46 13.29 0 22.56-9.49ZM456.31-398h45.54q.38-24.46 7.65-44.04 7.27-19.58 37.04-44.88 29.84-26.39 42.46-49.85 12.61-23.46 12.61-51.66 0-49.42-32.34-79.88-32.35-30.46-83.65-30.46-44.39 0-78.62 22.77-34.23 22.77-50.46 59.62l41.84 16.15q11.39-26.85 32.43-41.77 21.04-14.92 51.81-14.92 36.69 0 57.3 20.04 20.62 20.03 20.62 49.42 0 21.61-12.23 40.15T513-508.92q-29.23 26-42.96 51.3-13.73 25.31-13.73 59.62Zm23.76 298q-78.22 0-147.4-29.92t-120.99-81.71q-51.81-51.79-81.75-120.94Q100-401.71 100-479.93q0-78.84 29.92-148.21t81.71-120.68q51.79-51.31 120.94-81.25Q401.71-860 479.93-860q78.84 0 148.21 29.92t120.68 81.21q51.31 51.29 81.25 120.63Q860-558.9 860-480.07q0 78.22-29.92 147.4t-81.21 120.99q-51.29 51.81-120.63 81.75Q558.9-100 480.07-100Zm-.07-45.39q139.69 0 237.15-97.76 97.46-97.77 97.46-236.85 0-139.69-97.46-237.15-97.46-97.46-237.15-97.46-139.08 0-236.85 97.46-97.76 97.46-97.76 237.15 0 139.08 97.76 236.85 97.77 97.76 236.85 97.76ZM480-480Z',
    'eye': 'M590.31-389.78q45.46-45.56 45.46-110.31 0-64.76-45.55-110.22-45.56-45.46-110.31-45.46-64.76 0-110.22 45.55-45.46 45.56-45.46 110.31 0 64.76 45.55 110.22 45.56 45.46 110.31 45.46 64.76 0 110.22-45.55Zm-189.04-31.49q-32.12-32.11-32.12-78.73 0-46.62 32.12-78.73 32.11-32.12 78.73-32.12 46.62 0 78.73 32.12 32.12 32.11 32.12 78.73 0 46.62-32.12 78.73-32.11 32.12-78.73 32.12-46.62 0-78.73-32.12ZM230.23-297.04Q118-374.08 61.54-500 118-625.92 230.18-702.96 342.35-780 479.95-780q137.59 0 249.82 77.04Q842-625.92 898.46-500 842-374.08 729.82-297.04 617.65-220 480.05-220q-137.59 0-249.82-77.04ZM480-500Zm218.65 170.85Q798.23-392.92 850.46-500q-52.23-107.08-151.81-170.85-99.57-63.76-218.65-63.76-119.08 0-218.65 63.76Q161.77-607.08 108.92-500q52.85 107.08 152.43 170.85 99.57 63.76 218.65 63.76 119.08 0 218.65-63.76Z',
    'flask': 'M179.69-140q-32 0-45.27-29.39-13.26-29.38 8.81-53.69l245.69-282.69v-268.84h-79.3V-820h340.76v45.39h-79.3v268.84l245.69 282.69q22.07 24.31 8.81 53.69Q812.31-140 780.31-140H179.69Zm-8.92-45.39h618.46L525.69-489.15v-285.46h-91.38v285.46L170.77-185.39ZM478.38-480Z',
    'close': 'm250.92-218.92-32-32L448-480 218.92-709.08l32-32L480-512l229.08-229.08 32 32L512-480l229.08 229.08-32 32L480-448 250.92-218.92Z',
    'chev': 'M536.92-480.62 342.77-675.15l32.61-32.62 226.77 227.15-226.77 226.77-32.61-32.61 194.15-194.16Z',
    'back': 'M266.31-457.31 512-212l-32 32-300-300 300-300 32 32-245.69 245.31H780v45.38H266.31Z',
    'check': 'M379.15-258.31 168.62-468.85l32.61-32.23 177.92 177.93 379-379.39 32.62 32.62-411.62 411.61Z',
    'approvals': 'M210-290h180v-60H210v60Zm372-84.23L765.77-558 723-600.77l-141 142-57-57L483.23-473 582-374.23ZM210-450h180v-60H210v60Zm0-160h180v-60H210v60ZM94.31-140v-680h771.38v680H94.31Zm45.38-45.39h680.62v-589.22H139.69v589.22Zm0 0v-589.22 589.22Z',
    'approvals-fill': 'M210-290h180v-60H210v60Zm372-84.23L765.77-558 723-600.77l-141 142-57-57L483.23-473 582-374.23ZM210-450h180v-60H210v60Zm0-160h180v-60H210v60ZM94.31-140v-680h771.38v680H94.31Z',
    'cats': 'M140-512.69V-820h307.31v307.31H140ZM140-140v-307.31h307.31V-140H140Zm372.69-372.69V-820H820v307.31H512.69Zm0 372.69v-307.31H820V-140H512.69Zm-327.3-418.08h216.53v-216.53H185.39v216.53Zm372.69 0h216.53v-216.53H558.08v216.53Zm0 372.69h216.53v-216.53H558.08v216.53Zm-372.69 0h216.53v-216.53H185.39v216.53Zm372.69-372.69Zm0 156.16Zm-156.16 0Zm0-156.16Z',
    'lists': 'M384.69-208.39v-45.38H820v45.38H384.69Zm0-248.92v-45.38H820v45.38H384.69Zm0-249.54v-45.38H820v45.38H384.69ZM198.65-174.08q-24.07 0-41.05-16.39-16.98-16.39-16.98-40.49t16.7-40.8q16.7-16.7 40.8-16.7 24.1 0 40.49 17.17Q255-254.11 255-230.27q0 23.02-16.55 39.61-16.56 16.58-39.8 16.58Zm0-248.92q-24.07 0-41.05-16.62-16.98-16.61-16.98-40.38 0-23.77 17.06-40.38Q174.74-537 198.69-537q23.14 0 39.72 16.62Q255-503.77 255-480q0 23.77-16.55 40.38Q221.89-423 198.65-423Zm-41.42-266.15q-16.61-16.62-16.61-40.39t16.61-40.38q16.62-16.62 40.58-16.62 23.96 0 40.57 16.62Q255-753.31 255-729.54q0 23.77-16.62 40.39-16.61 16.61-40.57 16.61t-40.58-16.61Z',
    'settings': 'M440.46-130v-209.23h45.39V-257H830v45.38H485.85V-130h-45.39ZM130-211.62V-257h225.08v45.38H130Zm179.69-164.07v-81.62H130v-45.38h179.69v-82.85h45.39v209.85h-45.39Zm130.77-81.62v-45.38H830v45.38H440.46Zm164.46-163.84V-830h45.39v81.62H830V-703H650.31v81.85h-45.39ZM130-703v-45.38h389.54V-703H130Z',
    'staff': 'M384.69-530.31q-37.38-37.38-37.38-95.5 0-58.11 37.38-95.3 37.39-37.2 95.31-37.2t95.31 37.2q37.38 37.19 37.38 95.3 0 58.12-37.38 95.5-37.39 37.39-95.31 37.39t-95.31-37.39ZM180-187.69v-75.93q0-32.23 17.08-56.15t44.38-36.77q63.16-28.07 121.77-42.31 58.62-14.23 116.77-14.23t116.46 14.54q58.31 14.54 121.46 42 27.92 12.85 45 36.77T780-263.62v75.93H180Zm45.39-45.39h509.22v-30.54q0-15.61-9.88-29.92-9.88-14.31-25.81-22.46-59-28.69-111.3-40.19-52.3-11.5-107.62-11.5-55.32 0-108.43 11.5-53.11 11.5-111.11 40.19-15.92 8.15-25.5 22.46-9.57 14.31-9.57 29.92v30.54Zm316.99-330.15q24.93-24.92 24.93-62.38 0-37.47-24.93-62.39-24.92-24.92-62.38-24.92T417.62-688q-24.93 24.92-24.93 62.39 0 37.46 24.93 62.38 24.92 24.92 62.38 24.92t62.38-24.92ZM480-625.61Zm0 392.53Z',
    'history': 'M477-140q-137.85 0-235.5-95.69T140-469.85h45.39Q190-351 273.69-268.19q83.7 82.8 203.31 82.8 124.31 0 210.58-87.07 86.27-87.08 86.27-211.39 0-122.07-86.89-206.42-86.88-84.34-209.96-84.34-64.54 0-121.73 28.3-57.19 28.31-100.42 75.85h100.77v45.38H175.46V-805h45.39v103.69q49.31-55.23 115.8-86.96Q403.15-820 477-820q70.77 0 132.92 26.46 62.16 26.46 108.77 72.46 46.62 46 73.58 107.54 26.96 61.54 26.96 131.92 0 70.77-26.96 133.12-26.96 62.35-73.58 108.46-46.61 46.12-108.77 73.08Q547.77-140 477-140Zm131.85-182.77L458.31-471.69v-210.54h45.38v191.69l137.77 135.16-32.61 32.61Z',
    'ret': 'M272.85-220v-45.39H579q67.69 0 115.69-46.11 48-46.12 48-113.38 0-67.27-48-113.2Q646.69-584 579-584H266.69l118.62 118.62-32 31.99L180-606.69 353.31-780l32 32-118.62 118.62H578q86.54 0 148.31 59.19 61.77 59.19 61.77 145.11 0 85.93-61.77 145.5Q664.54-220 578-220H272.85Z',
    'wait': 'm630.08-295.46 33.84-33.85-159-160.01v-200.22h-45.38v218.85l170.54 175.23ZM480.07-100q-78.22 0-147.4-29.92t-120.99-81.71q-51.81-51.79-81.75-120.94Q100-401.71 100-479.93q0-78.22 29.92-147.4t81.71-120.99q51.79-51.81 120.94-81.75Q401.71-860 479.93-860q78.22 0 147.4 29.92t120.99 81.71q51.81 51.79 81.75 120.94Q860-558.29 860-480.07q0 78.22-29.92 147.4t-81.71 120.99q-51.79 51.81-120.94 81.75Q558.29-100 480.07-100ZM480-480Zm0 334.61q138.08 0 236.35-98.26 98.26-98.27 98.26-236.35 0-138.08-98.26-236.35-98.27-98.26-236.35-98.26-138.08 0-236.35 98.26-98.26 98.27-98.26 236.35 0 138.08 98.26 236.35 98.27 98.26 236.35 98.26Z',
    'mode-light': 'M575.15-384.85q39.46-39.46 39.46-95.15 0-55.69-39.46-95.15-39.46-39.46-95.15-39.46-55.69 0-95.15 39.46-39.46 39.46-39.46 95.15 0 55.69 39.46 95.15 39.46 39.46 95.15 39.46 55.69 0 95.15-39.46Zm-222.61 32.31Q300-405.08 300-480q0-74.92 52.54-127.46Q405.08-660 480-660q74.92 0 127.46 52.54Q660-554.92 660-480q0 74.92-52.54 127.46Q554.92-300 480-300q-74.92 0-127.46-52.54ZM200-457.31H50v-45.38h150v45.38Zm710 0H760v-45.38h150v45.38ZM457.31-760v-150h45.38v150h-45.38Zm0 710v-150h45.38v150h-45.38ZM267.39-662.62l-93.08-90.46 32.23-33.61L296.77-694l-29.38 31.38Zm486.69 488.7-91.46-92.7L693.61-298l92.08 91.08-31.61 33ZM662-693.61l91.08-92.08 33.61 31.61-92.08 91.46L662-693.61ZM173.92-206.54 266-298l31.23 31.23-90.69 92.85-32.62-32.62ZM480-480Z',
    'mode-dark': 'M481.15-140q-141.66 0-240.83-99.17-99.16-99.16-99.16-240.83 0-135.77 92.11-232.88 92.11-97.12 225.57-105.2 4.16 0 9.12.31 4.96.31 13.96.49-27.15 30.9-41.96 71.74-14.81 40.85-14.81 85.54 0 98.33 68.84 167.17Q562.82-424 661.15-424q44.31 0 85.35-13.69 41.04-13.69 71.5-38.61.23 7.38.54 11.23.3 3.84.3 7.38-7.69 133.46-104.8 225.57Q616.92-140 481.15-140Zm0-45.39q103.23 0 181.35-62.49 78.11-62.5 101.19-149.66-23.46 9.46-49.82 14.19-26.36 4.74-52.72 4.74-116.92 0-199.15-82.23T379.77-660q0-23.23 4.42-48.62 4.42-25.38 15.5-56.15-92.61 28.16-152.88 107.47-60.27 79.31-60.27 177.3 0 122.77 85.92 208.69t208.69 85.92Zm-5.53-289.69Z',
    'mode-system': 'M331.86-129.92q-69.37-29.92-120.68-81.21-51.31-51.29-81.25-120.63Q100-401.1 100-479.93q0-78.84 29.92-148.21t81.21-120.68q51.29-51.31 120.63-81.25Q401.1-860 479.93-860q78.84 0 148.21 29.92t120.68 81.21q51.31 51.29 81.25 120.63Q860-558.9 860-480.07q0 78.84-29.92 148.21t-81.21 120.68q-51.29 51.31-120.63 81.25Q558.9-100 480.07-100q-78.84 0-148.21-29.92ZM495.38-145q134.31-8.08 226.77-102.73 92.46-94.65 92.46-232.27t-92.07-232.08Q630.46-806.54 495.38-815v670Z',
    'scan': 'M100-698.92V-860h161.08v45.39H145.39v115.69H100ZM100-100v-161.08h45.39v115.69h115.69V-100H100Zm598.92 0v-45.39h115.69v-115.69H860V-100H698.92Zm115.69-598.92v-115.69H698.92V-860H860v161.08h-45.39ZM694.54-264.46H751V-208h-56.46v-56.46Zm0-112.92H751v56.46h-56.46v-56.46Zm-56.08 56.46h56.08v56.46h-56.08v-56.46ZM582-264.46h56.46V-208H582v-56.46Zm-56.46-56.46H582v56.46h-56.46v-56.46Zm112.92-112.93h56.08v56.47h-56.08v-56.47ZM582-377.38h56.46v56.46H582v-56.46Zm-56.46-56.47H582v56.47h-56.46v-56.47ZM751-752v225.85H525.54V-752H751ZM433.85-433.85V-208H208v-225.85h225.85Zm0-318.15v225.85H208V-752h225.85Zm-40.39 503.61v-145.07H248.39v145.07h145.07Zm0-318.15v-145.07H248.39v145.07h145.07Zm317.15 0v-145.07H565.92v145.07h144.69Z'
  };
  var ic = function (n, filled) { var d = (filled && I[n + '-fill']) || I[n]; return '<svg class="ico" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>'; };

  /* ---------- data (brief 5.3) ---------- */
  var STAFF = { owner: { name: 'Asha', role: 'Owner', ini: 'A' }, manager: { name: 'Ravi', role: 'Manager', ini: 'R' }, editor: { name: 'Meena', role: 'Catalog Editor', ini: 'M' } };
  var ROLE_LABEL = { owner: 'Owner', manager: 'Manager', editor: 'Catalog Editor' };
  var CATS = ['Anklets', 'Chains and Pendants', 'Earrings', 'Bangles and Bracelets', 'Rings', 'Toe rings', 'Silver Gifting'];
  var PREFIX = { 'Anklets': 'ANK', 'Chains and Pendants': 'CHN', 'Earrings': 'EAR', 'Bangles and Bracelets': 'BNG', 'Rings': 'RNG', 'Toe rings': 'RNG', 'Silver Gifting': 'GFT' };
  var STATUS_WORD = { live: 'Live', draft: 'Draft', needs: 'Needs price', waiting: 'Waiting', problem: 'Problem' };
  function seed() {
    return {
      products: [
        { code: 'ANK-0142', name: 'Ghungroo anklet pair, 80% silver', status: 'live', price: 2480, stock: 6, photo: true },
        { code: 'ANK-0143', name: 'Plain chain anklet pair, 92.5%', status: 'needs', price: null, stock: 4, photo: true },
        { code: 'EAR-0031', name: 'Peacock jhumka earrings, 92.5%', status: 'draft', price: 3150, stock: 2, photo: false },
        { code: 'RNG-0007', name: 'Rose-gold finish leaf ring (silver underneath), 92.5%', status: 'live', price: 1240, pend: 1290, stock: 5, photo: true },
        { code: 'BNG-0019', name: 'Kada bangle, 80% silver', status: 'live', price: 5900, stock: 1, photo: true },
        { code: 'GFT-0004', name: 'Coin pendant gift box, 92.5%', status: 'live', price: 1980, pend: 2050, stock: 3, photo: true },
        { code: 'CHN-0011', name: 'Box chain 18 inch, 92.5%', status: 'live', price: 4320, stock: 9, photo: true },
        { code: 'RNG-0012', name: 'Toe ring pair, 60% silver', status: 'draft', price: 640, stock: 12, photo: true }
      ],
      approvals: [
        { id: 1, who: 'Ravi', at: '10:42', code: 'RNG-0007', old: 1240, price: 1290, st: 'pending' },
        { id: 2, who: 'Ravi', at: '10:31', cat: 'Oxidised 92.5%', code: null, st: 'pending' },
        { id: 3, who: 'Ravi', at: '09:58', code: 'GFT-0004', old: 1980, price: 2050, st: 'pending' }
      ],
      counts: { prices: 12, ready: 2, missing: 4, low: 5, live: 142, drafts: 9, archived: 3 },
      recent: ['ANK-0143', 'EAR-0031', 'BNG-0019']
    };
  }
  var S = Object.assign({ role: 'owner', brandNew: false, practice: false, clear: false, frame: 'phone', seq: 13, checked: {}, now: '10:44' }, seed());
  var $root = document.documentElement;

  /* ---------- frame state ---------- */
  function mkFrame(k) { return { k: k, el: null, screen: { n: 'today' }, stack: [], sheet: null, q: '', sel: 0, loading: false, seen: false, toasts: [], qa: null, opener: null }; }
  var F = { phone: mkFrame('phone'), computer: mkFrame('computer') };
  var tid = 0;

  var P = function (code) { return S.products.filter(function (p) { return p.code === code; })[0]; };
  var pending = function () { return S.approvals.filter(function (a) { return a.st === 'pending'; }); };
  var apN = function () { return pending().length + (R4.batchCount ? R4.batchCount() : 0); }; /* waiting single requests plus waiting batches (each batch counts as 1) */
  var missing = function (p) { var m = []; if (!p.photo) m.push('photo'); if (p.price == null) m.push('price'); return m; };
  var visible = function () { return (S.brandNew ? S.products.filter(function (p) { return p.added; }) : S.products).filter(function (p) { return p.status !== 'archived'; }); };
  function ds(p) { return p.status === 'archived' ? 'draft' : (p.status === 'waiting' && S.role === 'editor') ? 'needs' /* an Editor is not told that a price waits */ : (p.code === 'GFT-0004' && S.role === 'manager') ? 'problem' : p.status; } /* L1: GFT-0004 is LIVE with a waiting price for the Owner; PROBLEM only for the Manager whose request was sent back */

  /* ---------- menus per role (brief 1.2) ---------- */
  function bottomItems() {
    var r = S.role, a = [{ id: 'today', l: 'Today', i: 'today', badge: todayBadge() }, { id: 'products', l: 'Products', i: 'products' }, { id: 'add', l: 'Add', i: 'plus', add: true }];
    if (r !== 'editor') a.push({ id: 'prices', l: 'Prices', i: 'prices', badge: S.brandNew || S.clear ? 0 : S.counts.prices });
    a.push({ id: 'more', l: 'More', i: 'more' });
    return a;
  }
  function todayBadge() { return S.brandNew || S.clear ? 0 : S.role === 'editor' ? 0 : S.role === 'owner' ? apN() : sentBack5().length; }
  function moreGroups() {
    var r = S.role, g = [];
    if (r !== 'editor') g.push({ t: 'Work', items: [{ id: 'approvals', l: r === 'owner' ? 'Approvals' : 'Sent for approval', i: 'approvals', tail: r === 'owner' ? String(apN()) : '' }, ORDERS5] });
    var shop = [{ id: 'cats', l: 'Categories', i: 'cats', tail: r === 'owner' ? 'Edit' : 'Look' }];
    if (r !== 'editor') shop.push({ id: 'lists', l: 'Size lists and tags', i: 'lists' });
    if (r === 'owner') shop.push({ id: 'settings', l: 'Settings', i: 'settings' });
    g.push({ t: 'Shop set-up', items: shop });
    var ppl = [];
    if (r === 'owner') ppl.push({ id: 'staff', l: 'People', i: 'staff' });
    if (r !== 'editor') ppl.push({ id: 'history', l: 'History', i: 'history' });
    if (ppl.length) g.push({ t: 'People and records', items: ppl });
    g.push({ t: 'Always', items: [{ id: 'practice', l: 'Practice', i: 'flask', tail: S.practice ? 'On' : '' }, { id: 'help', l: 'Help', i: 'help' }, { id: 'you', l: 'You', i: 'staff', tail: STAFF[r].name }] });
    return g;
  }
  /* hidden nav slot for orders (Round 5 spec 9); shown only by the control strip */
  var ORDERS5 = { id: 'orders', l: 'Orders', i: 'products', future: 'orders' };
  function railGroups() {
    var r = S.role, ap = apN();
    if (r === 'editor') return { main: [{ id: 'today', l: 'Today', i: 'today' }, { id: 'products', l: 'Products', i: 'products' }, { id: 'cats', l: 'Categories', i: 'cats' }] };
    return {
      main: [{ id: 'today', l: 'Today', i: 'today' }, { id: 'products', l: 'Products', i: 'products' }, { id: 'prices', l: 'Prices', i: 'prices', badge: S.brandNew || S.clear ? 0 : S.counts.prices },
        { id: 'approvals', l: r === 'owner' ? 'Approvals' : 'Sent for approval', i: 'approvals', badge: S.brandNew || S.clear ? 0 : (r === 'owner' ? ap : 0) }, ORDERS5],
      shop: [{ id: 'cats', l: 'Categories', i: 'cats' }, { id: 'lists', l: 'Size lists and tags', i: 'lists' }].concat(r === 'owner' ? [{ id: 'settings', l: 'Settings', i: 'settings' }] : []),
      people: (r === 'owner' ? [{ id: 'staff', l: 'People', i: 'staff' }] : []).concat([{ id: 'history', l: 'History', i: 'history' }])
    };
  }

  function sinceNew() { return S.newMark == null ? 0 : S.products.length - S.newMark; }
  function glance() { var n = sinceNew(); return S.brandNew ? (n > 0 ? n + (n === 1 ? ' product so far.' : ' products so far.') : 'No products yet.') : (S.role === 'manager' && waitingN5() ? waitingN5() + ' sent for approval · ' : '') + S.counts.live + ' live · ' + S.counts.drafts + ' drafts · ' + S.counts.archived + ' archived'; }
  function skeleton() {
    var row = '<div class="srow"><span class="bar" style="width:44px;height:30px"></span><span style="flex:1"><span class="bar" style="display:block;width:70%"></span></span><span class="skel-stamp"></span></div>';
    return '<div class="skel" aria-busy="true" aria-label="Loading"><span class="bar" style="width:40%;height:26px"></span><span class="bar" style="width:60%"></span>' + row + row + row + row + '</div>';
  }
  function stamp(s) { return '<span class="stamp" data-s="' + s + '">' + STATUS_WORD[s] + '</span>'; }
  function thumb(p, big) { return '<span class="thumb' + (big ? ' big' : '') + '" aria-hidden="true">' + (p.photo === false ? 'NO<br>PHOTO' : esc(p.code).replace('-', '-<br>')) + '</span>'; }

  function pageH(t, sub) { return '<div class="page-h"><h1 class="h1">' + t + '</h1><div class="rule" aria-hidden="true"></div>' + (sub || '') + '</div>'; }
  /* ---------- Products ---------- */
  function pendLine(p) { return p.pend != null && S.role !== 'editor' ? '<span class="pend" data-pend="price">New price waiting: <span class="price">' + money(p.pend) + '</span></span>' : ''; }
  /* ---------- Product page header, preview, stubs ---------- */
  function productHTML(f) {
    var p = P(f.screen.code); if (!p) return '<p class="empty">Not found.</p>';
    var m = missing(p), sec = function (id, t) { return '<section class="sect" id="s-' + f.k + '-' + id + '"><h2 tabindex="-1" data-sec="' + id + '">' + t + '</h2><p class="sub">Comes in Round 3.</p></section>'; };
    var head = '<div class="phead"><div class="crumb"><button class="icon-btn" data-act="back" aria-label="Back">' + ic('back') + '</button><span class="mono">' + p.code + '</span></div><h1 class="h1">' + esc(p.name) + '</h1><div class="row">' + stamp(ds(p)) + pendLine(p) + '<button class="btn" data-act="preview" data-arg="' + p.code + '">' + ic('eye') + 'Preview</button><button class="icon-btn" data-act="pmore" aria-label="More for this product">' + ic('more') + '</button></div></div>';
    var body = head + sec('photos', 'Photos') + sec('basics', 'Basics') + sec('sizes', 'Sizes and stock') + sec('price', 'Price') + sec('details', 'More details');
    var links = m.length ? '<span class="miss">Missing: </span>' + m.map(function (x, i) { return (i ? ', ' : '') + '<button class="link" data-act="jump" data-arg="' + (x === 'photo' ? 'photos' : 'price') + '">' + x + '</button>'; }).join('') + ic('chev') : 'Ready to publish';
    var pub = p.status === 'live'
      ? '<span class="reason">Live now.</span>'
      : '<button class="btn primary" data-act="publish" data-arg="' + p.code + '" ' + (m.length ? 'aria-disabled="true" aria-describedby="why-' + f.k + '"' : '') + '>Publish</button>';
    var bar = '<div class="ready"><span class="msg">' + links + (m.length ? '<span class="sr" id="why-' + f.k + '">Add ' + m.join(' and ') + ' to publish.</span>' : '') + '</span><button class="btn" data-act="preview" data-arg="' + p.code + '">' + ic('eye') + 'Preview</button>' + pub + '</div>';
    return { body: body, bar: bar };
  }
  function previewHTML(f) { return R6.preview(f); } /* Round 6: r6.js */
  var STUB = { prices: 'Prices' }; /* the other set-up screens are real now (r5.js); Prices is drawn by r4.js */
  function stubHTML(f) { return pageH(STUB[f.screen.n]) + '<p class="stub">Not part of the Round 1 and 2 mocks.</p>'; }

  function componentsHTML(f) {
    var sheetEx = '<div class="sheet static"><div class="sheet-grab"></div><div class="sheet-head"><span class="sheet-title">Sheet title</span><button class="icon-btn" aria-label="Close sheet">' + ic('close') + '</button></div><div class="sheet-body">Sheet body</div><div class="sheet-foot"><button class="btn primary full">Primary action</button></div></div>';
    var sample = { code: 'ANK-0142', name: 'Ghungroo anklet pair', status: 'live', price: 2480, stock: 6, photo: true };
    return '<div class="comp">' + pageH('Component sheet') +
      '<section><h2>Status stamps</h2><div class="stamps">' + ['live', 'draft', 'needs', 'waiting', 'problem'].map(stamp).join('') + '</div><p class="sub" style="padding-top:8px">Pending change on a live product:</p><div>' + stamp('live') + pendLine({ pend: 1290 }) + '</div></section>' +
      '<section><h2>Count boxes</h2><div class="stamps">' + ['waiting', 'needs', 'ink', 'problem'].map(function (t, i) { return '<span class="num cartouche" data-tone="' + t + '" style="font-size:28px">' + (i + 2) + '</span>'; }).join('') + '</div></section>' +
      '<section><h2>Buttons</h2><div class="btn-row"><button class="btn primary">Primary</button><button class="btn">Secondary</button><button class="btn danger">Destructive</button><button class="btn primary" aria-disabled="true" aria-describedby="why-c">Disabled</button></div><p class="reason" id="why-c">Add a photo to publish.</p></section>' +
      '<section><h2>Text input</h2><div class="form"><label>Normal<input class="field" value="Toe ring pair"></label><label>Focus<input class="field is-focus" value="Toe ring pair"></label><label>Error<input class="field" aria-invalid="true" value=""><span class="err">Add a name.</span></label></div></section>' +
      '<section><h2>Table row</h2><table><tbody><tr class="is-sel"><td class="mono">ANK-0142</td><td>Ghungroo anklet pair</td><td>' + stamp('live') + '</td><td class="num-r price">₹2,480</td></tr><tr><td class="mono">RNG-0012</td><td>Toe ring pair</td><td>' + stamp('draft') + '</td><td class="num-r price">₹640</td></tr></tbody></table></section>' +
      '<section><h2>Product card</h2><div class="list"><div class="prow">' + thumb(sample) + '<span class="mid"><span class="nm">' + sample.name + '</span><span class="meta"><span class="mono">' + sample.code + '</span>' + stamp('live') + '</span></span><span class="end"><span class="price">₹2,480</span><span>6 pcs</span></span></div></div></section>' +
      '<section><h2>Bottom sheet</h2>' + sheetEx + '</section>' +
      '<section><h2>Toast</h2><div class="toast" style="position:static;max-width:360px">Published Toe ring pair.<button>Undo</button></div></section>' +
      '<section><h2>Skeleton row</h2><div class="skel"><div class="srow"><span class="bar" style="width:44px;height:30px"></span><span style="flex:1"><span class="bar" style="display:block;width:70%"></span></span><span class="skel-stamp"></span></div></div></section>' +
      '<section><h2>Badge</h2><div class="nav-sample"><button class="nav-btn" aria-current="page" style="position:relative">' + ic('today', true) + 'Today<span class="badge">3</span></button><button class="nav-btn">' + ic('products') + 'Products</button></div></section></div>';
  }

  /* ---------- chrome ---------- */
  function phoneChrome(f, content) {
    var bar = bottomItems().map(function (b) {
      var cur = (f.screen.n === b.id) || (b.id === 'products' && f.screen.n === 'product');
      return '<button class="nav-btn' + (b.add ? ' add' : '') + '" data-act="nav" data-arg="' + b.id + '"' + (cur && !b.add ? ' aria-current="page"' : '') + '>' + ic(b.i, cur && !b.add) + '<span>' + b.l + '</span>' + (b.badge ? '<span class="badge">' + b.badge + '</span>' : '') + '</button>';
    }).join('');
    return '<div class="app app--phone" ' + (f.sheet ? 'inert' : '') + '><div class="topbar"><button class="icon-btn" data-act="opensearch" aria-label="Search">' + ic('search') + '</button><span class="title h-title">' + titleOf(f) + '</span><button class="icon-btn" data-act="openyou" aria-label="You, ' + STAFF[S.role].name + '"><span class="avatar" data-look-hook="initials">' + STAFF[S.role].ini + '</span></button><button class="icon-btn" data-act="openhelp" aria-label="Help for this screen">' + ic('help') + '</button></div>' + content + '<nav class="bottombar" aria-label="Main">' + bar + '</nav></div>';
  }
  function railBtn(f, b) { var cur = f.screen.n === b.id || (b.id === 'products' && f.screen.n === 'product'); return '<button class="rail-btn" data-act="nav" data-arg="' + b.id + '"' + (b.future ? ' data-future="' + b.future + '"' : '') + (cur ? ' aria-current="page"' : '') + '>' + ic(b.i, cur) + '<span>' + b.l + '</span>' + (b.badge ? '<span class="badge inline">' + b.badge + '</span>' : '') + '</button>'; }
  function titleOf(f) { var n = f.screen.n; return n === 'today' ? 'Today' : n === 'products' || n === 'product' ? 'Products' : n === 'approvals' ? (S.role === 'owner' ? 'Approvals' : 'Sent for approval') : n === 'components' ? 'Components' : R5.titles[n] || STUB[n] || ''; }
  function computerChrome(f, content) {
    var g = railGroups(), rail = '<nav class="rail" aria-label="Main"><div class="logo">ARGIVA</div>' + g.main.map(function (b) { return railBtn(f, b); }).join('');
    if (g.shop) rail += '<div class="rail-group">Shop set-up</div>' + g.shop.map(function (b) { return railBtn(f, b); }).join('');
    if (g.people) rail += '<div class="rail-group">People and records</div>' + g.people.map(function (b) { return railBtn(f, b); }).join('');
    rail += '<div class="foot"><button class="rail-btn" data-act="nav" data-arg="practice" data-icon="practice">' + ic('flask') + '<span>Practice</span></button><button class="rail-btn" data-act="nav" data-arg="help">' + ic('help') + '<span>Help</span></button><button class="rail-btn" data-act="nav" data-arg="you"><span class="avatar">' + STAFF[S.role].ini + '</span><span>You</span></button></div></nav>';
    var top = '<div class="topbar">' + (f.screen.n === 'product' ? '<span class="title crumbs"><button class="link" data-act="nav" data-arg="products">Products</button> › <span class="mono">' + (/^NEW-/.test(f.screen.code) ? 'New product' : f.screen.code) + '</span></span>' : '') + '<div class="searchbox">' + ic('search') + '<label class="sr" for="sq-c">Search products by name or code</label><input id="sq-c" data-keep="sq" role="combobox" aria-expanded="' + (!!f.q && f.screen.n !== 'products') + '" aria-controls="dd-c" aria-autocomplete="list" autocomplete="off" placeholder="' + 'Search name or code (press /)' + '" value="' + esc(f.screen.n === 'products' ? (f.screen.pq || '') : f.q) + '"><div class="dropdown" id="dd-c" role="listbox" aria-label="Search results" ' + (f.q && f.screen.n !== 'products' ? '' : 'hidden') + '>' + (f.screen.n === 'products' ? '' : searchResults(f)) + '</div></div><button class="btn" data-future="scan" data-act="scan">' + ic('scan') + 'Scan</button><button class="btn primary" data-act="add">' + ic('plus') + 'Add product</button></div>';
    return '<div class="app app--computer" ' + (f.sheet ? 'inert' : '') + '>' + rail + '<div class="main">' + top + content + '</div></div>';
  }
  /* Future room (RFID, later): the ONE lookup "find a piece by code or tag". The search box and Quick add both call it; stock count and order picking would too.
     Code first, then name. When tags exist, resolve a tag id to its piece code here, before the code check. There is no tag data in this mock. */
  function findPiece(codeOrTag) {
    if (R4.fp) return R4.fp(codeOrTag);
    var q = String(codeOrTag || '').trim().toUpperCase();
    if (!q) return { byCode: [], byName: [], all: [], exact: null };
    var byCode = S.products.filter(function (p) { return p.code.indexOf(q) > -1; });
    var byName = S.products.filter(function (p) { return p.code.indexOf(q) < 0 && p.name.toUpperCase().indexOf(q) > -1; });
    return { byCode: byCode, byName: byName, all: byCode.concat(byName), exact: S.products.filter(function (p) { return p.code === q; })[0] || null };
  }
  function scanNote(v) {
    if (!String(v || '').trim()) return '';
    var h = findPiece(v);
    return h.exact ? 'Already in the shop: ' + h.exact.code + ', ' + h.exact.name + '.' : h.all.length ? 'Closest: ' + h.all[0].code + ', ' + h.all[0].name + '.' : 'No piece has this code yet.';
  }
  function searchResults(f) {
    if (!f.q.trim()) return '';
    var hit = findPiece(f.q), byCode = hit.byCode, byName = hit.byName;
    var all = byCode.concat(byName); f.sel = Math.min(f.sel, Math.max(all.length - 1, 0));
    if (!all.length) return '<p style="padding:12px">Nothing found.</p>';
    var out = '', i = 0;
    var group = function (t, arr) { if (!arr.length) return; out += '<div class="menu-group" style="padding:8px 12px 0">' + t + '</div>'; arr.forEach(function (p) { out += '<button role="option" aria-selected="' + (i === f.sel) + '" class="pick' + (i === f.sel ? ' is-sel' : '') + '" data-act="found" data-arg="' + p.code + '"><span class="mono">' + p.code + '</span><span class="nm">' + esc(p.name) + '</span></button>'; i++; }); };
    group('Codes', byCode); group('Names', byName);
    return out;
  }

  /* ---------- sheets ---------- */
  function sheetHTML(f) {
    var s = f.sheet; if (!s) return '';
    var comp = f.k === 'computer', cls = 'sheet' + (comp && s.t !== 'search' ? ' dialog' : '') + (s.t === 'search' && !comp ? ' full' : '');
    var title = '', body = '', foot = '';
    var rr = R3.sheet(f);
    if (rr) { title = rr.title; body = rr.body; foot = rr.foot || ''; if (rr.cls) cls = rr.cls; }
    else if (s.t === 'more') {
      title = 'More';
      body = moreGroups().map(function (g) { return '<div class="menu-group">' + g.t + '</div>' + g.items.map(function (it) { return '<button class="menu-item" data-act="menu" data-arg="' + it.id + '"' + (it.future ? ' data-future="' + it.future + '"' : '') + '>' + (it.id === 'you' ? '<span class="avatar">' + STAFF[S.role].ini + '</span>' : ic(it.i)) + '<span>' + it.l + '</span>' + (it.tail ? (it.id === 'approvals' && /^[1-9]\d*$/.test(it.tail) ? '<span class="badge inline">' + it.tail + '</span>' : '<span class="tail">' + it.tail + '</span>') : '') + '</button>'; }).join(''); }).join('');
    } else if (s.t === 'search') {
      title = 'Search';
      body = '<label class="sr" for="sq-p">Search products by name or code</label><input id="sq-p" class="field" data-keep="sq" autocomplete="off" placeholder="Name or code" value="' + esc(f.q) + '"><div id="sr-p" style="padding-top:8px">' + (f.q ? searchResults(f) : '') + '</div>';
    } else if (s.t === 'help') {
      title = 'Help';
      body = '<p><strong>' + titleOf(f) + '</strong></p><p class="sub" style="padding-top:8px">A short note for this screen goes here. Help topics come in Round 5.</p>';
    } else if (s.t === 'you') {
      var u = STAFF[S.role]; title = 'You';
      body = '<p><span class="avatar">' + u.ini + '</span> ' + u.name + ', ' + u.role + '</p>' + ['Change password', 'Sign out', 'Forget this browser'].map(function (x) { return '<button class="menu-item" data-act="toast" data-arg="Sample only">' + x + '</button>'; }).join('');
    } else if (s.t === 'pmore') {
      title = 'This product'; body = ['Copy product', 'Archive'].map(function (x) { return '<button class="menu-item" data-act="toast" data-arg="Sample only">' + x + '</button>'; }).join('');
    } else if (s.t === 'qa') {
      title = 'Quick add'; var q = f.qa, ok = qaOk(q);
      body = '<form class="form" data-form="qa" novalidate>' +
        /* Future room (RFID, later): hidden Scan slot. Revealed only by the control strip checkbox. A scanner types a code like a keyboard, so a plain field plus findPiece is enough to start. */
        '<div class="scanslot" data-future="scan"><label>Scan or type a code<input class="field mono" data-scan="qa" autocomplete="off" value="' + esc(q.scan || '') + '"></label><button type="button" class="btn" data-act="qascan">' + ic('scan') + 'Scan</button><span class="reason" data-scan-note>' + esc(scanNote(q.scan)) + '</span></div>' +
        '<div><div class="label" style="padding-top:0">Photo</div>' + (q.photo ? '<span class="thumb" aria-hidden="true">PHOTO<br>ADDED</span> <button type="button" class="btn" data-act="qaphoto">Remove photo</button>' : '<button type="button" class="btn" data-act="qaphoto">' + ic('plus') + 'Add photo</button>') + '</div>' +
        '<label>Name<input class="field" name="name" data-qa="name" value="' + esc(q.name) + '"' + (q.err ? ' aria-invalid="true" aria-describedby="qa-err"' : '') + '>' + (q.err ? '<span class="err" id="qa-err">Add a name.</span>' : '') + '</label>' +
        '<label>Category<select class="field" data-qa="cat">' + CATS.map(function (c) { return '<option' + (c === q.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' +
        '<label>Price<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-qa="price" value="' + esc(q.price) + '"></span></label>' +
        '<div class="qty-wrap"><label for="qa-qty">Quantity</label><div class="stepper"><button type="button" class="btn" data-act="qty" data-arg="-1" aria-label="One less">−</button><input id="qa-qty" class="field price" inputmode="numeric" data-qa="qty" value="' + esc(q.qty) + '"><button type="button" class="btn" data-act="qty" data-arg="1" aria-label="One more">+</button></div></div>' +
        '<details class="more"' + (q.details ? ' open' : '') + '><summary>' + ic('chev') + 'More details (optional)</summary><label>Weight in grams<input class="field price" inputmode="decimal" data-qa="wt" value="' + esc(q.wt) + '"></label></details></form>';
      foot = '<div class="btn-row"><button class="btn" data-act="qasave" data-arg="draft">Save as draft</button><button class="btn primary" data-act="qasave" data-arg="publish" id="qa-pub" aria-describedby="qa-why"' + (ok ? '' : ' aria-disabled="true"') + '>Save and publish</button></div><span class="reason" id="qa-why">' + (ok ? '' : esc(qaWhy(q))) + '</span>';
    }
    return '<div class="scrim" data-act="closesheet"></div><div class="' + cls + '" role="dialog" aria-modal="true" aria-label="' + title + '"><div class="sheet-grab"></div><div class="sheet-head"><span class="sheet-title">' + title + '</span><button class="icon-btn" data-act="closesheet" aria-label="Close">' + ic('close') + '</button></div><div class="sheet-body">' + body + '</div>' + (foot ? '<div class="sheet-foot">' + foot + '</div>' : '') + '</div>';
  }
  function qaOk(q) { return !!(q.name.trim() && q.price && q.photo); }
  function qaWhy(q) { var m = []; if (!q.photo) m.push('a photo'); if (!q.name.trim()) m.push('a name'); if (!q.price) m.push('a price'); return 'Add ' + m.join(', ') + ' to publish.'; }

  /* ---------- render ---------- */
  function renderFrame(f, focusKey) {
    if (!f.el) return;
    var sc = f.screen, content = '', a, isPrev = sc.n === 'preview';
    var wrap = function (inner, bar) { return '<main class="content" id="main-' + f.k + '" tabindex="-1">' + inner + '</main>' + (bar || ''); };
    if (R5.screens[sc.n]) { a = R5.screens[sc.n](f); content = typeof a === 'string' ? wrap(a) : wrap(a.body, a.bar); }
    else if (sc.n === 'products') { a = R4.list(f); content = wrap(a.body, a.bar); }
    else if (sc.n === 'prices') { a = R4.prices(f); content = wrap(a.body, a.bar); }
    else if (sc.n === 'product') { a = R3.product(f); content = typeof a === 'string' ? wrap(a) : wrap(a.body, a.bar); }
    else if (sc.n === 'preview') content = '<main class="content" id="main-' + f.k + '" style="padding:0" tabindex="-1">' + previewHTML(f).raw + '</main>';
    else if (sc.n === 'compare') content = wrap(R3.compare(f));
    else if (sc.n === 'components') content = wrap(componentsHTML(f));
    else content = wrap(stubHTML(f));
    var inner = isPrev ? '<div class="app app--preview" ' + (f.sheet ? 'inert' : '') + '>' + content + '</div>' : f.k === 'phone' ? phoneChrome(f, content) : computerChrome(f, content);
    var band = S.practice ? '<div class="band"><span>Practice. Nothing here reaches customers.</span><button data-act="practice-off">Exit practice</button></div>' : '';
    var toasts = isPrev || f.sheet ? '' : f.toasts.map(function (t) { return '<div class="toast"><span>' + esc(t.text) + '</span>' + (t.undo ? '<button data-act="undo" data-arg="' + t.id + '">Undo</button>' : '') + (t.action ? '<button data-act="' + t.action.act + '" data-arg="' + esc(t.action.arg) + '">' + esc(t.action.label) + '</button>' : '') + '</div>'; }).join('');
    var prevFocus = focusKey || currentKey(f);
    var sc0 = f.el.querySelector('.content'), sb0 = f.el.querySelector('.sheet-body'), skey = sc.n + '|' + sc.code, sbk = f.sheet ? f.sheet.t : '', stp = sc0 && f._sk === skey ? sc0.scrollTop : 0, sbp = sb0 && f._sbk === sbk && sbk ? sb0.scrollTop : 0;
    f.el.setAttribute('data-practice', S.practice ? '1' : '0');
    f.el.innerHTML = '<div class="ribbon">SAMPLE DATA, made up</div>' + band + inner + (isPrev ? '' : '<div class="toasts" role="status" aria-live="polite">' + toasts + '</div>') + sheetHTML(f);
    var bar = f.el.querySelector('.actionbar, .ready');
    f._sk = skey; f._sbk = sbk; var c1 = f.el.querySelector('.content'), b1 = f.el.querySelector('.sheet-body'); if (c1 && stp) c1.scrollTop = stp; if (b1 && sbp) b1.scrollTop = sbp;
    /* --bar-h lifts the toasts above sticky bars: the Ready or action bar, and on a phone the sticky "Save stock" foot while it is on screen (Round 4 wording fix) */
    var bh = bar ? bar.offsetHeight : 0, tf = f.k === 'phone' && f.el.querySelector('.tblfoot');
    if (tf && c1) { var tr = tf.getBoundingClientRect(), cr = c1.getBoundingClientRect(); if (tr.height && tr.top < cr.bottom && tr.bottom > cr.top) bh += tf.offsetHeight; }
    f.el.style.setProperty('--bar-h', bh + 'px');
    if (prevFocus) restore(f, prevFocus);
    if (R4.after) R4.after(f);
  }
  function currentKey(f) {
    var e = document.activeElement; if (!e || !f.el.contains(e)) return null;
    if (e.dataset.keep) return { keep: e.dataset.keep, pos: e.selectionStart };
    if (e.dataset.act) return { act: e.dataset.act, arg: e.dataset.arg };
    if (e.dataset.fid) return { fid: e.dataset.fid, pos: e.selectionStart };
    if (e.dataset.qa) return { qa: e.dataset.qa };
    return null;
  }
  function restore(f, k) {
    var sel = k.fid ? '[data-fid="' + k.fid + '"]' : k.keep ? '[data-keep="' + k.keep + '"]' : k.qa ? '[data-qa="' + k.qa + '"]' : '[data-act="' + k.act + '"]' + (k.arg != null ? '[data-arg="' + k.arg + '"]' : '');
    var els = f.el.querySelectorAll(sel), e = els[0];
    if (e) { e.focus(); if ((k.keep || k.fid) && e.setSelectionRange && k.pos != null) try { e.setSelectionRange(k.pos, k.pos); } catch (x) {} }
  }
  function renderAll() { renderFrame(F.phone); renderFrame(F.computer); }

  /* ---------- navigation and actions ---------- */
  function visitToday(f) {
    if (f.seen) { f.loading = false; return; }
    f.seen = true; f.loading = true; var t = ++tid; f._t = t;
    setTimeout(function () { if (f._t === t) { f.loading = false; if (f.screen.n === 'today') renderFrame(f); } }, 700);
  }
  function go(f, n, p) {
    f.stack.push(f.screen); if (f.stack.length > 20) f.stack.shift();
    f.screen = Object.assign({ n: n }, p || {}); f.sheet = null;
    if (n === 'today') visitToday(f);
    renderFrame(f, null); focusMain(f);
  }
  function focusMain(f) { var m = f.el.querySelector('main'); if (m && !document.activeElement.closest('.strip')) m.focus({ preventScroll: true }); }
  function reset(f, n) { f.stack = []; f.screen = { n: n }; f.sheet = null; f.q = ''; if (n === 'today') visitToday(f); renderFrame(f, null); }
  function toast(f, text, undo, action) {
    var t = { id: ++tid, text: text, undo: undo, action: action, since: f.sheet ? null : Date.now() }, dur = undo || action ? 10000 : 3000; f.toasts = [t]; renderFrame(f);
    /* B7: a toast never covers an open sheet. It is held while a sheet is open and its time starts when the sheet closes. */
    var tick = function () {
      setTimeout(function () {
        if (f.toasts.indexOf(t) < 0) return;
        if (f.sheet) { t.since = null; return tick(); }
        if (!t.since) t.since = Date.now();
        var el = f.el.querySelector('.toast'); // stay while hovered or focused
        if (el && (el.matches(':hover') || el.contains(document.activeElement))) { t.since = Date.now(); return tick(); }
        if (Date.now() - t.since < dur) return tick();
        f.toasts = f.toasts.filter(function (x) { return x !== t; }); renderFrame(f);
      }, 100);
    };
    tick();
  }
  function clearToasts() { F.phone.toasts = []; F.computer.toasts = []; }
  function setPractice(v) { if (v && !S.practice) S._snap = JSON.stringify({ p: S.products, a: S.approvals, c: S.counts, r: S.recent }); else if (!v && S.practice && S._snap) { var o = JSON.parse(S._snap); S.products = o.p; S.approvals = o.a; S.counts = o.c; S.recent = o.r; S._snap = null; } R3.practiceChanged(v); S.practice = v; clearToasts(); syncStrip(); renderAll(); }
  function openSheet(f, t, opener) { f.opener = opener || currentKey(f); f.sheet = { t: t }; renderFrame(f, null); var b = f.el.querySelector('.sheet input, .sheet button.icon-btn'); var inp = [].slice.call(f.el.querySelectorAll('.sheet input.field')).filter(function (x) { return x.offsetParent !== null; })[0]; /* first visible: the hidden Scan slot must not take focus */ (f.k === 'phone' && t === 'qa' ? b : (inp || b)).focus(); }
  function closeSheet(f) { if (!f.sheet) return; if (R3.beforeClose && R3.beforeClose(f)) return; f.sheet = null; renderFrame(f, null); if (f.opener) restore(f, f.opener); }
  function openQA(f, pre) { R3.openQA(f, pre); }
  function addProduct(f, publish) {
    var q = f.qa; if (!q.name.trim()) { q.err = true; renderFrame(f, { qa: 'name' }); return; }
    if (publish && !qaOk(q)) return;
    var code = PREFIX[q.cat] + '-' + String(S.seq++).padStart(4, '0');
    var p = { code: code, name: q.name.trim(), status: publish ? 'live' : 'draft', price: q.price ? Number(String(q.price).replace(/[^\d]/g, '')) : null, stock: Number(q.qty) || 0, photo: q.photo, added: true };
    S.products.unshift(p); S.recent.unshift(code);
    if (publish) S.counts.live++; else { S.counts.drafts++; if (missing(p).length) S.counts.missing++; else S.counts.ready++; }
    f.sheet = null; f.stack.push(f.screen); f.screen = { n: 'product', code: code };
    renderAll();
    toast(f, publish ? 'Published.' : 'Saved as draft.', null);
    focusMain(f);
  }
  function navTo(f, id) {
    if (id === 'add') return openQA(f);
    if (id === 'more') return openSheet(f, 'more');
    if (id === 'practice') { setPractice(!S.practice); return; }
    if (id === 'you') return openSheet(f, 'you');
    if (id === 'help' && f.k === 'phone') return openSheet(f, 'help');
    if (id === 'today' || id === 'products' || R5.screens[id] || STUB[id]) { f.stack = []; f.screen = { n: id }; f.sheet = null; if (id === 'today') visitToday(f); renderFrame(f, null); focusMain(f); }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var fe = b.closest('.frame'); if (!fe) return;
    var f = F[fe.dataset.frame], act = b.dataset.act, arg = b.dataset.arg;
    if (b.getAttribute('aria-disabled') === 'true') return;
    if (R3.act(f, act, arg, b, e)) return;
    switch (act) {
      case 'nav': navTo(f, arg); break;
      case 'menu': if (arg === 'practice') { f.sheet = null; setPractice(!S.practice); } else if (arg === 'you') { f.sheet = { t: 'you' }; renderFrame(f, null); } else if (arg === 'help') { f.sheet = { t: 'help' }; renderFrame(f, null); } else go(f, arg); break;
      case 'go': { var pr = arg.split('|'); if (pr[0] === 'products') go(f, 'products', { f: pr[1] || 'all' }); else go(f, pr[0]); break; }
      case 'check': { var c = arg.split('|'); if (c[1] === 'add') openQA(f); else { S.checked[c[0]] = true; go(f, c[1]); } break; }
      case 'add': openQA(f); break;
      case 'copylast': { var lp = P(S.recent[0]) || S.products[0]; openQA(f, { name: 'Copy of ' + lp.name.split(',')[0], price: lp.price || '', qty: String(lp.stock) }); break; }
      case 'product': if (f.screen.n === 'products') f.screen.hl = arg; /* coming back to the table shows the row you left (selected row) */ go(f, 'product', { code: arg }); break;
      case 'back': { var prev = f.stack.pop(); f.screen = prev || { n: 'today' }; if (f.screen.n === 'today') visitToday(f); renderFrame(f, null); focusMain(f); break; }
      case 'filter': f.screen.f = arg; renderFrame(f); break;
      case 'openyou': openSheet(f, 'you'); break;
      case 'qty': { var qn = Math.max(0, (Number(f.qa.qty) || 0) + Number(arg)); f.qa.qty = String(qn); renderFrame(f, { act: 'qty', arg: arg }); break; }
      case 'undo': { var t = f.toasts.filter(function (x) { return String(x.id) === arg; })[0]; if (t && t.undo) t.undo(); f.toasts = f.toasts.filter(function (x) { return x !== t; }); renderAll(); break; }
      case 'opensearch': openSheet(f, 'search'); break;
      case 'openhelp': openSheet(f, 'help'); break;
      case 'closesheet': closeSheet(f); break;
      case 'found': f.q = ''; f.sheet = null; f.stack.push(f.screen); f.screen = { n: 'product', code: arg }; renderFrame(f, null); focusMain(f); break;
      case 'preview': go(f, 'preview', { code: arg || f.screen.code }); break;
      case 'pmore': openSheet(f, 'pmore'); break;
      case 'jump': { var h = f.el.querySelector('[data-sec="' + arg + '"]'); if (h) { h.scrollIntoView({ block: 'center' }); h.focus(); } break; }
      case 'publish': { var pp = P(arg), old = pp.status; pp.status = 'live'; S.counts.live++; renderAll(); toast(f, 'Published. ', function () { pp.status = old; S.counts.live--; renderAll(); }); break; }
      case 'scan': { var sq = f.el.querySelector('#sq-c'); if (sq) sq.focus(); break; }
      case 'qascan': { var si = f.el.querySelector('[data-scan]'); if (si) si.focus(); break; }
      case 'qaphoto': f.qa.photo = !f.qa.photo; renderFrame(f, { act: 'qaphoto' }); break;
      case 'qasave': addProduct(f, arg === 'publish'); break;
      case 'practice-on': setPractice(true); break;
      case 'practice-off': setPractice(false); break;
      case 'toast': toast(f, arg); break;
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe) return; var f = F[fe.dataset.frame];
    if (t.dataset.scan) { f.qa.scan = t.value; var nt = f.el.querySelector('[data-scan-note]'); if (nt) nt.textContent = scanNote(t.value); return; }
    if (t.dataset.qa) {
      var k = t.dataset.qa; f.qa[k === 'wt' ? 'wt' : k] = t.value; if (k === 'name' && t.value) f.qa.err = false;
      var pub = f.el.querySelector('#qa-pub'), why = f.el.querySelector('#qa-why'), ok = qaOk(f.qa);
      if (pub) { if (ok) pub.removeAttribute('aria-disabled'); else pub.setAttribute('aria-disabled', 'true'); why.textContent = ok ? '' : qaWhy(f.qa); }
    } else if (t.dataset.keep === 'sq' && f.k === 'computer' && f.screen.n === 'products') {
      R4.search(f, t.value);
    } else if (t.dataset.keep === 'sq') {
      f.q = t.value; f.sel = 0;
      var dd = f.el.querySelector('#dd-c'), sr = f.el.querySelector('#sr-p');
      if (dd) { dd.innerHTML = searchResults(f); dd.hidden = !f.q; t.setAttribute('aria-expanded', String(!!f.q)); }
      if (sr) sr.innerHTML = f.q ? searchResults(f) : '';
    } else if (t.dataset.keep === 'pq') {
      R4.search(f, t.value);
    }
  });
  document.addEventListener('change', function (e) { var t = e.target; if (t.dataset && t.dataset.qa === 'cat') { var f = F[t.closest('.frame').dataset.frame]; f.qa.cat = t.value; } });
  document.addEventListener('toggle', function (e) { var d = e.target; if (d.matches && d.matches('details.more')) { var f = F[d.closest('.frame').dataset.frame]; if (f.qa) f.qa.details = d.open; } }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    var fe = e.target.closest && e.target.closest('.frame'), f = fe && F[fe.dataset.frame];
    if (e.key === 'Escape' && f && f.sheet) { e.preventDefault(); closeSheet(f); return; }
    if (e.key === 'Escape' && f && f.q && e.target.dataset.keep === 'sq' && f.k === 'computer') { f.q = ''; renderFrame(f); return; }
    if (f && f.sheet && e.key === 'Tab') { // focus trap inside the sheet
      var els = [].slice.call(f.el.querySelectorAll('.sheet button, .sheet input, .sheet select, .sheet textarea, .sheet summary, .sheet a')).filter(function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!els.length) return; var first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (f && e.target.dataset.keep === 'sq' && f.k === 'computer' && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
      var opts = f.el.querySelectorAll('#dd-c [data-act="found"]'); if (!opts.length) return;
      if (e.key === 'Enter') { e.preventDefault(); opts[f.sel].click(); return; }
      e.preventDefault(); f.sel = (f.sel + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
      f.el.querySelector('#dd-c').innerHTML = searchResults(f);
    }
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
      e.preventDefault();
      if (visibleFrames().indexOf('computer') > -1) { var i = F.computer.el.querySelector('#sq-c'); if (i) i.focus(); } else if (!F.phone.sheet) openSheet(F.phone, 'search');
    }
  });

  /* ---------- control strip and layout ---------- */
  function visibleFrames() { return window.innerWidth >= 1400 ? ['phone', 'computer'] : [S.frame]; }
  function applyLayout() {
    var vf = visibleFrames();
    ['phone', 'computer'].forEach(function (k) { F[k].el.parentNode.hidden = vf.indexOf(k) < 0; });
    var need = vf.reduce(function (s, k) { return s + (k === 'phone' ? 402 : 1292) + 32; }, 16), vw = window.innerWidth;
    $('.stage').style.setProperty('--zoom', Math.min(1, (vw - 8) / need).toFixed(3));
  }
  function syncStrip() {
    var s = function (id, v) { var e = document.getElementById(id); if (e) e.checked = v; };
    s('t-new', S.brandNew); s('t-prac', S.practice); s('t-clear', S.clear);
    ['owner', 'manager', 'editor'].forEach(function (r) { s('r-' + r, S.role === r); });
    ['phone', 'computer'].forEach(function (r) { s('f-' + r, S.frame === r); });
    ['light', 'dark', 'system'].forEach(function (m) { s('m-' + m, ($root.getAttribute('data-mode-pref') || 'system') === m); });
    s('t-future', /scan/.test($root.getAttribute('data-show-future') || ''));
  }
  function wire() {
    var on = function (id, fn) { var e = document.getElementById(id); if (e) e.addEventListener('change', fn); };
    ['owner', 'manager', 'editor'].forEach(function (r) { on('r-' + r, function () { S.role = r; ['phone', 'computer'].forEach(function (k) { var n = F[k].screen.n; if (r === 'editor' && (n === 'approvals' || n === 'prices' || n === 'settings' || n === 'staff' || n === 'history' || n === 'lists')) F[k].screen = { n: 'today' }; F[k].sheet = null; F[k].stack = []; if (F[k].screen.n === 'today') visitToday(F[k]); }); clearToasts(); renderAll(); }); });
    on('t-new', function (e) { S.brandNew = e.target.checked; S.newMark = S.products.length; renderAll(); });
    on('t-prac', function (e) { var v = e.target.checked; R5.whenSaved(function () { setPractice(v); }); }); /* waits for a running save, as the buttons do */
    on('t-clear', function (e) { S.clear = e.target.checked; renderAll(); });
    /* Mode: the inline head script owns storage and resolving; CSS tokens do the whole switch, so frames are not re-rendered. */
    ['light', 'dark', 'system'].forEach(function (m) { on('m-' + m, function () { if (window.__setMode) window.__setMode(m); }); });
    on('t-future', function (e) { if (e.target.checked) $root.setAttribute('data-show-future', 'scan'); else $root.removeAttribute('data-show-future'); });
    ['phone', 'computer'].forEach(function (k) { on('f-' + k, function () { S.frame = k; applyLayout(); }); });
    var c = document.getElementById('go-comp'); if (c) c.addEventListener('click', function () { ['phone', 'computer'].forEach(function (k) { F[k].screen = { n: 'components' }; F[k].sheet = null; renderFrame(F[k]); }); });
    var r = document.getElementById('go-reset'); if (r) r.addEventListener('click', function () { R5.beforeSeed(); var d = seed(); S.products = d.products; S.approvals = d.approvals; S.counts = d.counts; S.recent = d.recent; S.seq = 13; S.checked = {}; R3.reset(); ['phone', 'computer'].forEach(function (k) { F[k].toasts = []; F[k].seen = false; reset(F[k], 'today'); }); });
    window.addEventListener('resize', applyLayout);
  }
/*__R3__*/
  function init() {
    var q = new URLSearchParams(location.search);
    if (q.get('embed')) document.body.classList.add('embed');
    if (q.get('frame')) S.frame = q.get('frame');
    if (q.get('role')) S.role = q.get('role');
    ['phone', 'computer'].forEach(function (k) { F[k].el = document.querySelector('[data-frame="' + k + '"]'); });
    [].slice.call(document.querySelectorAll('i[data-ico]')).forEach(function (e) { e.outerHTML = ic(e.getAttribute('data-ico')); });
    syncStrip(); wire(); R3.wire(); applyLayout();
    visitToday(F.phone); visitToday(F.computer); renderAll();
    window.__mock = { S: S, F: F, I: I, R3: R3, toast: toast };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
