export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === 'className') {
      node.className = String(value);
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'htmlFor') {
      node.htmlFor = String(value);
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(node.style, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset' && typeof value === 'object') {
      Object.entries(value).forEach(([name, data]) => {
        node.dataset[name] = String(data);
      });
    } else {
      node.setAttribute(key, String(value));
    }
  }

  const childItems = Array.isArray(children) ? children : [children];
  for (const child of childItems) {
    if (child === undefined || child === null || child === false) {
      continue;
    }
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function formatPrice(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new TypeError('Price must be a non-negative whole number of cents.');
  }
  return `\u20A6${(cents / 100).toLocaleString('en-NG', {
    maximumFractionDigits: 0,
  })}`;
}
