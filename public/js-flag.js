// Marks that JavaScript runs, before first paint: hero.css then hides the
// hero until its layers have loaded and plays the intro. Without JS the
// prerendered hero simply shows.
document.documentElement.classList.add("js");
