// The module bundle runs after parsing. Static markup already contains the limit.
for (const control of document.querySelectorAll(".emp-form [maxlength][aria-describedby]")) {
    const hint = document.getElementById(control.getAttribute("aria-describedby"));
    if (!hint) continue;
    const updateCount = () => {
        hint.textContent = control.value.length + "/" + control.maxLength;
    };
    updateCount();
    control.addEventListener("input", updateCount);
}
