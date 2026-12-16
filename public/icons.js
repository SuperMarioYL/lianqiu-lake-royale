const paths = {
  stride: 'M13 4a1.6 1.6 0 1 1 3.2 0A1.6 1.6 0 1 1 13 4M5 13l2-4 5-1.5 4 4.5 3 1M12 8l-2 6 5 3 2 5M10 14l-2 5-4 3',
  swap: 'M3 8h17l-4-4M21 16H4l4 4',
  rotate: 'M3 9c1.4-2.4 5-3.5 9-3.5 5.5 0 10 2.4 10 5.5s-4.5 5.5-10 5.5S2 14.1 2 11m1-6v4.5l4.5.1M15 13l-3.5 3.5L15 20',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM6 6h1v1H6zM17 6h1v1h-1zM6 17h1v1H6zM14 14h3v3h-3v4m7-7v3m-3 4h3v-1',
  flag: 'M5 22V3m0 1c5-6 9 5 16 0v11c-7 5-11-6-16 0m3-9v5m6-3v5m4-4v5',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  arrow: 'M12 2 3 21l9-5 9 5-9-19Z',
  copy: 'M8 8h13v13H8zM4 16H3V3h13v1',
  photo: 'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  edit: 'M14 5l5 5M4 16L17 3a2 2 0 0 1 3 3L7 20l-4 1z',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  gear: 'M10 2h4l.6 2.5 2 .9L19 4l2 3.5-1.9 1.8.3 2.2L22 13l-1 4-2.6.1-1.5 1.6.1 2.1-4 1.2-1.5-2-2.2-.5L7 21l-3-3 1-2.3-.9-2.1L2 13V9l2.6-.6L6 6.7 5.5 4l3-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  menu: 'M3 6h18M3 12h18M3 18h18',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  keys: 'M2 5h20v14H2zM6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8',
  add: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-1a5 5 0 0 1 5-5h5q3 0 4 2.5M19 9v6m-3-3h6',
  go: 'M3 4l7 8-7 8m9-16 7 8-7 8',
  close: 'M5 5l14 14M5 19 19 5',
  rank: 'M3 11h5v10H3zm6-7h6v17H9zm7 10h5v7h-5z',
  parcel: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4',
  terminal: 'M8 3h8v18H8zM11 18h2M5 7q-3 5 0 10M19 7q3 5 0 10',
  ascend: 'M5 5h14v14H5zM12 16V9l-3 3m3-3 3 3M2 8h3m-3 4h3m-3 4h3M19 8h3m-3 4h3m-3 4h3',
  storage: 'M3 3l9 3 9-3v3l-9 3-9-3zM3 10l9 3 9-3v2l-9 3-9-3zM3 16l9 3 9-3v2l-9 3-9-3z',
  airbox: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z',
  shield: 'M3 4l9-2 9 2v7q-1 7-9 11-8-4-9-11z',
  heart: 'M2 9h7V2h6v7h7v6h-7v7H9v-7H2z',
  cross: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6M12 12h0',
  eye: 'M1 12q11-16 22 0-11 16-22 0 M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
}
export function icon(name) {
  return (
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon)
