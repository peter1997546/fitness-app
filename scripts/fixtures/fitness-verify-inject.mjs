/**
 * @param {import("playwright").Page} page
 */
export async function injectCoverageDom(page) {
  const mode = process.env["FITNESS_VERIFY_INJECT"];
  if (!mode) return;
  await page.evaluate((inject) => {
    document.getElementById("fv-inject")?.remove();
    const root = document.createElement("div");
    root.id = "fv-inject";
    if (inject === "blank") {
      const blank = document.createElement("button");
      blank.setAttribute("role", "button");
      root.append(blank);
    } else if (inject === "within") {
      root.append(coverageWithin("aa fv-eq", "10px"));
      root.append(coverageWithin("bb fv-eq", "80px"));
      const miss = document.createElement("div");
      miss.textContent = "fv-miss";
      root.append(miss);
      const hidden = document.createElement("div");
      hidden.textContent = "fv-hid";
      hidden.style.display = "none";
      root.append(hidden);
    }
    document.body.append(root);

    /**
     * @param {string} label
     * @param {string} top
     */
    function coverageWithin(label, top) {
      const wrap = document.createElement("div");
      wrap.style.marginTop = top;
      wrap.append(document.createTextNode(label));
      const button = document.createElement("button");
      button.setAttribute("role", "button");
      button.setAttribute("aria-label", "fv-go");
      button.textContent = "fv-go";
      wrap.append(button);
      return wrap;
    }
  }, mode);
}

/**
 * @param {import("playwright").Locator} locator
 * @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
 */
export async function hideAndBox(locator) {
  const handle = await locator.elementHandle();
  if (!handle) return null;
  await handle.evaluate((node) => {
    node.style.display = "none";
  });
  return handle.boundingBox();
}
