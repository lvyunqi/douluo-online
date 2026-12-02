function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function pickers({ key, label, options: entries, value: defaultValue }, swatches) {
  const field = node("fieldset", "creator-field");
  const list = node("div", key === "skin" ? "creator-choices is-palette" : "creator-choices");
  field.append(node("legend", "", label), list);
  const inputs = [];
  for (const [value, text] of Object.entries(entries)) {
    const choice = node("label", key === "skin" ? "creator-choice is-color" : "creator-choice");
    const radio = node("input");
    radio.type = "radio";
    radio.name = key;
    radio.value = value;
    radio.defaultChecked = value === defaultValue;
    choice.append(radio);
    if (swatches?.[value]) {
      const swatch = node("span", "creator-swatch");
      swatch.style.setProperty("--swatch", swatches[value]);
      swatch.setAttribute("aria-hidden", "true");
      choice.append(swatch);
    }
    choice.append(node("span", "", text));
    list.append(choice);
    inputs.push(radio);
  }
  return {
    field,
    update(value) {
      for (const input of inputs) input.checked = input.value === value;
    },
  };
}

function slider({ key, label, value, min, max, step }) {
  const field = node("label", "creator-field creator-range");
  const title = node("span");
  const output = node("output");
  const input = node("input");
  input.type = "range";
  input.name = key;
  input.min = min;
  input.max = max;
  input.step = step;
  input.defaultValue = value;
  output.setAttribute("aria-hidden", "true");
  title.append(node("span", "", label), output);
  field.append(title, input);
  const update = (amount) => {
    input.value = amount;
    output.value = amount === 0 ? "0" : (amount > 0 ? "+" : "") + Math.round(amount * 100);
  };
  update(value);
  return { field, update };
}

export function mountAppearanceFields(container, controls, { swatches = {}, onChange }) {
  const controlsByName = new Map(controls.map((control) => {
    const widget = control.type === "range" ? slider(control)
      : pickers(control, swatches[control.key]);
    container.append(widget.field);
    return [control.key, widget.update];
  }));

  container.addEventListener("input", ({ target }) => {
    const update = controlsByName.get(target.name);
    if (!update) return;
    const value = target.type === "range" ? target.valueAsNumber : target.value;
    if (target.type === "range") update(value);
    onChange(target.name, value);
  });

  return (settings) => {
    for (const [key, update] of controlsByName) update(settings[key]);
  };
}
