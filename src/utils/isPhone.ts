// True for phones. Tablets, laptops and narrow desktop windows return false.
export function isPhone(): boolean {
  const phoneUserAgent = /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
  // Also catches phones that ask for the "desktop site"
  const smallTouchScreen =
    window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;
  return phoneUserAgent || smallTouchScreen;
}
