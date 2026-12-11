const paths = {
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m10 5 7 7-7 7"/>',
  expand: '<path d="M13 4h7v7m0-7-8 8M9 6H5v13h13v-4"/>',
  stop: '<path fill="currentColor" stroke="none" d="M6 6h12v12H6z"/>',
  info: '<path d="M4 5h16v14H4zM8 9h8m-8 5h5"/>',
  trash: '<path d="M4 6h16M9 6V3.5h6V6M6 8l1 12h10l1-12m-8 2v7m4-7v7"/>',
  menu: '<path d="M3 5h18v14H3zM9 5v14"/>',
  attach: '<path d="m7 13 7.3-7.3a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a4.6 4.6 0 0 1-6.5-6.5l8.4-8.4M8 14l7.2-7.2"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  new: '<path d="M12 5H4v15h15v-8m-2-9 4 4-9 9-5 1 1-5z"/>',
  arrowUp: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
  sliders: '<path d="M4 7h3m5 0h8M4 17h9m5 0h2M7 4.5h5v5H7zm6 10h5v5h-5z"/>',
  image:
    '<path d="M3 5h18v14H3zm0 11 5-5 5 5 3-3 5 5"/><path fill="currentColor" stroke="none" d="M15 8h2.5v2.5H15z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  edit: '<path d="m15 4 5 5-10 10-6 1 1-6zm-2 2 5 5"/>',
  repeat: '<path d="m8 3-5 5 5 5M3 8h10a6 6 0 0 1 0 12h-2"/>',
  clock: '<path d="M6 3h12M6 21h12m-1-18v4l-5 5 5 5v4M7 21v-4l5-5-5-5V3"/>',
};
function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.image}</svg>`;
}
export { icon };
