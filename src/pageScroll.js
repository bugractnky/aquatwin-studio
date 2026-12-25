// The wheel scrolls the page, also while the pointer is over a 3D view. Ctrl (or a trackpad pinch,
// which browsers report as Ctrl + wheel) zooms the view instead.
export function wheelScrollsPage(host) {
  const pass = (event) => {
    if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
  };
  host.addEventListener("wheel", pass, { capture: true, passive: true });
  return () => host.removeEventListener("wheel", pass, { capture: true });
}
