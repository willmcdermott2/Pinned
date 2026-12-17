// Interim "who shows when zoomed out" list for the map: about 120 of the best-known courses in
// Great Britain and Ireland, roughly in order. Only used to decide which pins show at which zoom;
// it is never shown as a ranking. Swap for pinned's own community rankings once they exist
// (the map already lets those take over: see priority() in app/(tabs)/map.tsx).
export const FEATURED: string[] = [
  'royal-county-down', 'st-andrews-old', 'muirfield', 'royal-portrush', 'royal-dornoch', 'turnberry-ailsa', 'carnoustie', 'sunningdale-old',
  'ballybunion-old', 'kingsbarns', 'portmarnock', 'royal-birkdale', 'swinley-forest', 'royal-st-georges', 'lahinch-old', 'north-berwick',
  'cruden-bay', 'royal-aberdeen', 'european-club', 'castle-stuart-golf-links', 'walton-heath-old', 'woodhall-spa', 'ganton', 'royal-liverpool',
  'royal-lytham', 'prestwick', 'royal-troon', 'old-head', 'adare-manor', 'berkshire-red', 'wentworth-west', 'gleneagles-kings', 'machrihanish',
  'royal-porthcawl-golf-club', 'saunton-golf-course', 'st-enodoc-golf-club', 'royal-north-devon', 'formby-golf-club', 'hillside-golf-club',
  'southport-and-ainsdale-golf-club', 'the-west-lancashire-golf-club', 'silloth-on-solway-golf-club', 'seaton-carew-golf-club', 'alwoodley-golf-club',
  'moortown-golf-club', 'lindrick-golf-club', 'hollinwell', 'ferndown-golf-club', 'parkstone-golf-club', 'broadstone-golf-club', 'liphook-golf-club',
  'woking-golf-club', 'worplesdon-golf-club', 'west-hill-golf-club', 'new-zealand-golf-club', 'hankley-common-golf-club', 'st-george-s-hill-golf-club',
  'west-sussex-golf-club', 'rye-golf-club', 'royal-cinque-ports-golf-club', 'littlestone-golf-club', 'royal-west-norfolk-golf-club', 'hunstanton-golf-club',
  'sheringham-golf-links', 'beau-desert-golf-club', 'little-aston-golf-club', 'the-grove', 'luton-hoo-golf-course', 'royal-worlington-and-newmarket-golf-club',
  'frilford-heath-golf-course', 'huntercombe-golf-club', 'royal-ashdown-forest-golf-club', 'burnham-and-berrow-golf-club', 'trevose-golf-and-country-club',
  'pennard-golf-club', 'ashburnham-golf-club', 'clwb-golff-nefyn', 'tenby-golf-club', 'conwy-golf-club', 'loch-lomond-golf-course', 'nairn-golf-club',
  'brora-golf-club', 'golspie-golf-club', 'tain-golf-club', 'western-gailes-golf-club', 'dundonald-links', 'gullane-golf-club', 'the-renaissance-club',
  'archerfield-links', 'panmure-links', 'montrose-golf-links', 'murcar-links-golf-club', 'fraserburgh-golf-club', 'the-machrie', 'machrihanish-dunes-golf-course',
  'shiskine-golf-club', 'blairgowrie-golf-club', 'downfield', 'lundin-golf-club', 'elie-golf-course', 'leven-links-golf-course', 'dumbarnie-links',
  'new-course-st-andrews', 'jubilee-course', 'the-old-course-portstewart-golf-club', 'the-strand-portstewart-golf-club', 'castlerock-golf-club',
  'ardglass-golf-club', 'royal-belfast-golf-club', 'malone-golf-club', 'ballyliffin-golf-club', 'rosapenna-golf-course', 'portsalon-golf-club',
  'county-sligo-golf-club', 'enniscrone-golf-club', 'carne-golf-links', 'doonbeg-golf-course', 'tralee-golf-club', 'waterville-golf-links',
  'dooks-golf-club', 'druids-glen-golf-course', 'the-island-golf-club', 'royal-dublin-golf-club', 'baltray-golf-club', 'mount-juliet-golf-course',
];
// Earlier in the list = more prominent.
export const FEATURED_RANK = new Map(FEATURED.map((id, i) => [id, FEATURED.length - i]));
