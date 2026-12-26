import type { AskRequest } from '@/shared/store/ask.store';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Value = string | string[] | number | boolean;
const tags = new Set(('fieldset legend label input textarea select option optgroup p div span strong b em i small ' +
    'h1 h2 h3 h4 h5 h6 pre code br hr ul ol li table thead tbody tr th td blockquote').split(' '));
const inputTypes = new Set('radio checkbox text password number date time email url tel search range hidden'.split(' '));

function choice(name: string, value: string, text: string, multi = false, checked = false) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = multi ? 'checkbox' : 'radio';
    input.name = `field:${name}`;
    input.value = value;
    input.checked = checked;
    label.append(input, text);
    return label;
}

function card(source: Element) {
    const field = document.createElement('fieldset');
    const name = source.getAttribute('name') ?? '';
    const sides = document.createElement('div');
    field.dataset.card = name;
    for (const child of source.childNodes) appendSafe(field, child);
    const title = field.firstElementChild?.textContent || field.textContent || name;
    for (const [key, fallback] of [['yes', 'Да'], ['no', 'Нет']]) {
        const text = source.getAttribute(key) || source.parentElement?.getAttribute(key) || fallback;
        sides.append(choice(name, key, text));
    }
    sides.append(choice(name, '', 'Без ответа', false, true));
    const note = document.createElement('input');
    note.placeholder = 'Комментарий к карточке';
    note.setAttribute('aria-label', `${note.placeholder}: ${title}`);
    field.append(sides, note);
    return field;
}

// Parse in inert template content. Only freshly created controls and formatting
// enter the page: no actions, event attributes, arbitrary URLs or app-owned IDs.
function appendSafe(parent: HTMLElement, node: Node) {
    if (node.nodeType === Node.TEXT_NODE) return parent.append(node.textContent ?? '');
    if (!(node instanceof Element)) return;
    const tag = node.localName;
    if (tag === 'card') return parent.append(card(node));
    if (tag === 'img') {
        const src = node.getAttribute('src') ?? '';
        if (!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src)) return parent.append(node.getAttribute('alt') ?? '');
        const image = new Image();
        image.alt = node.getAttribute('alt') ?? '';
        image.src = src;
        return parent.append(image);
    }
    if (tag === 'form' || tag === 'booldeck' || tag === 'section' || tag === 'a') {
        for (const child of node.childNodes) appendSafe(parent, child);
        return;
    }
    if (!tags.has(tag)) return;
    const element = document.createElement(tag);
    const type = tag === 'input' ? node.getAttribute('type')?.toLowerCase() || 'text' : undefined;
    if (type) {
        if (!inputTypes.has(type)) return;
        element.setAttribute('type', type);
        // An agent's question is not a login form for this site.
        if (type === 'password') element.setAttribute('autocomplete', 'new-password');
    }
    if (node.id) element.id = `ask-field-${node.id}`;
    if (tag === 'label' && node.hasAttribute('for')) element.setAttribute('for', `ask-field-${node.getAttribute('for')}`);
    const name = node.getAttribute('name');
    if (name && ['input', 'select', 'textarea'].includes(tag)) element.setAttribute('name', `field:${name}`);
    for (const attr of ['value', 'checked', 'selected', 'multiple', 'required', 'disabled', 'min', 'max', 'step', 'minlength',
        'maxlength', 'placeholder', 'aria-label', 'label']) {
        if (type === 'password' && attr === 'value') continue;
        const value = node.getAttribute(attr);
        if (value !== null) element.setAttribute(attr, value);
    }
    for (const child of node.childNodes) appendSafe(element, child);
    parent.append(element);
}

function addChoices(root: HTMLElement, name: string, title: string, options: (string | { label: string; description?: string; preview?: string })[],
    multi = false, recommended?: number) {
    const field = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = title;
    field.append(legend);
    options.forEach((item, index) => {
        const option = typeof item === 'string' ? { label: item } : item;
        const label = choice(name, option.label, option.label, multi, index === recommended);
        const detail = option.description || option.preview;
        if (detail) {
            const hint = document.createElement('small');
            hint.textContent = detail;
            label.append(hint);
        }
        field.append(label);
    });
    root.append(field);
}

function bindGroup(inputs: HTMLInputElement[], custom: boolean, required: boolean) {
    const multi = inputs[0].type === 'checkbox';
    const last = inputs.at(-1)!;
    const other = custom ? document.createElement('input') : null;
    if (other) {
        other.placeholder = 'Свой вариант';
        other.setAttribute('aria-label', other.placeholder);
        (last.labels?.[0] ?? last).after(other);
    }
    function update(event?: Event) {
        if (!multi && other) {
            if (event?.target === other && other.value.trim()) inputs.forEach(input => { input.checked = false; });
            else if (event?.target instanceof HTMLInputElement && event.target.checked) other.value = '';
        }
        if (required) {
            const answered = other?.value.trim() || inputs.some(input => input.checked);
            inputs[0].setCustomValidity(answered ? '' : 'Выберите вариант ответа.');
        }
    }
    for (const input of inputs) {
        input.required = false;
        input.oninput = update;
    }
    if (other) other.oninput = update;
    update();
    return () => {
        const selected = inputs.filter(input => input.checked).map(input => input.value);
        const typed = other?.value.trim();
        return { selected, typed, value: multi && inputs.length > 1 ? (typed ? [...selected, typed] : selected) : typed || selected[0] };
    };
}

// Controls are owned by this form, not by the message stream. Reading once on
// submit keeps native keyboard, label, selection and IME behavior intact.
export function mountFields(root: HTMLElement, request: AskRequest) {
    root.replaceChildren();
    if (request.method === 'formDialog') {
        const template = document.createElement('template');
        template.innerHTML = request.args[0];
        for (const child of template.content.childNodes) appendSafe(root, child);
    } else if (request.method === 'askDialog') {
        for (const q of request.args[0]) addChoices(root, q.id, q.question, q.options, q.multi, q.multi ? undefined : q.recommended);
    } else if (request.method === 'select') {
        const [title, options, config] = request.args;
        const marked = config?.selectionMarker === 'checkbox';
        addChoices(root, 'answer', title, options.map((item, index) => {
            if (!marked || index >= (config.markableCount ?? options.length)) return item;
            const option = typeof item === 'string' ? { label: item } : item;
            return { ...option, description: [config.checkedIndices?.includes(index) ? 'Выбрано' : 'Не выбрано', option.description].filter(Boolean).join(' · ') };
        }));
    } else {
        const [title, text, options] = request.args;
        const label = document.createElement('label');
        const field = request.method === 'editor' ? document.createElement('textarea') : document.createElement('input');
        if (field instanceof HTMLTextAreaElement) field.value = text ?? '';
        else {
            field.type = options?.secret ? 'password' : 'text';
            if (options?.secret) field.autocomplete = 'new-password';
            field.placeholder = text ?? '';
        }
        label.append(title, field);
        root.append(label);
        return () => field.value;
    }

    const groups = new Map<string, HTMLInputElement[]>();
    const fields = new Map<string, () => Value | undefined>();
    for (const field of root.querySelectorAll<Control>('[name]')) {
        if (field.matches(':disabled') || field.closest('[data-card]')) continue;
        const name = field.name.slice('field:'.length);
        if (field instanceof HTMLSelectElement) {
            fields.set(name, () => {
                const selected = Array.from(field.selectedOptions).filter(o => !o.matches(':disabled')).map(o => o.value);
                return field.multiple ? selected : selected[0];
            });
        } else if (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) {
            const group = groups.get(name);
            if (group) group.push(field);
            else groups.set(name, [field]);
        } else {
            fields.set(name, () => field instanceof HTMLInputElement && Number.isFinite(field.valueAsNumber) &&
                (field.type === 'number' || field.type === 'range') ? field.valueAsNumber : field.value);
        }
    }
    const choices = new Map<string, ReturnType<typeof bindGroup>>();
    for (const [name, group] of groups) {
        const custom = request.method === 'askDialog' || (request.method === 'formDialog' && group.length > 1 &&
            !group.some(input => /^\s*(other|другое)(?:\s|:|$)/i.test(input.labels?.[0]?.textContent ?? '')));
        const required = request.method === 'select' || (request.method === 'askDialog' && group[0].type === 'radio') || group.some(input => input.required);
        const read = bindGroup(group, custom, required);
        choices.set(name, read);
        fields.set(name, () => read().value);
    }
    if (request.method === 'select') return () => choices.get('answer')!().selected[0];
    if (request.method === 'askDialog') return () => ({ kind: 'submit', results: request.args[0].map(q => {
        const { selected, typed } = choices.get(q.id)!();
        return { id: q.id, question: q.question, options: q.options.map(o => o.label), multi: !!q.multi,
            selectedOptions: selected, customInput: typed || undefined };
    }) });
    return () => {
        const data: Record<string, Value> = Object.create(null);
        for (const [name, read] of fields) {
            const value = read();
            if (value !== undefined) data[name] = value;
        }
        const notes = [];
        for (const field of root.querySelectorAll<HTMLElement>('[data-card]')) {
            const name = field.dataset.card!;
            const selected = field.querySelector<HTMLInputElement>('input:checked')!;
            if (selected.value) data[name] = selected.value === 'yes';
            const input = field.querySelector<HTMLInputElement>('input:not([name])')!;
            const text = input.value.trim();
            if (text) notes.push({ name, question: field.firstElementChild?.textContent, option: selected.labels?.[0]?.textContent, value: data[name], text });
        }
        return { data, notes: notes.length ? notes : undefined };
    };
}
