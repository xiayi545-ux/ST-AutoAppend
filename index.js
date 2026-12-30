(() => {
    const ctx = SillyTavern.getContext();
    const box = document.querySelector('#send_textarea');
    const host = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings');
    if (!box || !host || document.getElementById('st-autoappend')) return;
    const cfg = ctx.extensionSettings.stAutoAppend ??= {
        enabled: true, mode: 'live', separator: 'none', text: '',
    };
    // Retain the 1.0 draft and its separator as the initial choice.
    if (!cfg.presets?.length) {
        cfg.presets = [
            {name: '自定义', text: cfg.text, separator: cfg.separator},
            ...[
                ['自然对话', '请用符合角色身份的口语接话，保留自然的停顿。'],
                ['推进剧情', '请让角色主动做一件推动剧情的事，把下一步选择留给我。'],
                ['动作细节', '请聚焦当前动作，写清人物的姿态、表情和紧接着的反应。'],
                ['简短回复', '请用一到三句话回应，给我留出接话的空间。'],
                ['文风跟随', '请沿用当前文风范例的选词、句式和节奏，集中描写本轮重点。'],
            ].map(([name, text]) => ({name, text, separator: 'line'})),
        ];
        cfg.active = 0;
        ctx.saveSettingsDebounced();
    }
    const panel = document.createElement('div');
    panel.id = 'st-autoappend';
    panel.className = 'inline-drawer';
    panel.innerHTML = `
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>输入框自动追加</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <label class="checkbox_label"><input type="checkbox" data-key="enabled">启用自动追加</label>
            <label>当前预设
                <select class="text_pole" style="width:100%;min-height:44px" data-pick></select>
            </label>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px">
                <button type="button" class="menu_button" data-op="add">新增</button>
                <button type="button" class="menu_button" data-op="copy">复制</button>
                <button type="button" class="menu_button" data-op="rename">改名</button>
                <button type="button" class="menu_button" data-op="remove">删除</button>
            </div>
            <label>追加时机
                <select class="text_pole" data-key="mode">
                    <option value="live">输入时实时追加</option>
                    <option value="send">发送时追加</option>
                </select>
            </label>
            <label>衔接方式
                <select class="text_pole" data-key="separator">
                    <option value="none">直接衔接</option>
                    <option value="space">一个空格</option>
                    <option value="line">换行</option>
                    <option value="blank">空一行</option>
                </select>
            </label>
            <label>追加内容
                <textarea class="text_pole" rows="5" data-key="text" placeholder="填入每条消息末尾要加的文字，可换行"></textarea>
            </label>
            <small aria-live="polite"></small>
        </div>`;
    host.append(panel);
    let tail = '', manual = false, composing = false, writing = false;
    const suffix = () => ({ none: '', space: ' ', line: '\n', blank: '\n\n' }[cfg.separator] ?? '') + cfg.text;
    const eligible = s => cfg.enabled && cfg.text.trim() && s.trim() && !s.trimStart().startsWith('/');

    function replaceEnd(start, text) {
        const a = box.selectionStart, b = box.selectionEnd, dir = box.selectionDirection;
        writing = true;
        try {
            box.setRangeText(text, start, box.value.length, 'preserve');
            box.setSelectionRange(Math.min(a, start), Math.min(b, start), dir);
            box.dispatchEvent(new Event('input', { bubbles: true }));
        } finally { writing = false; }
    }

    function sync(sending = false) {
        if (writing || composing) return;
        const value = box.value;
        if (!value) { tail = ''; manual = false; return; }
        // Editing the suffix hands this draft over to the user.
        if (tail && !value.endsWith(tail)) {
            manual = true;
            tail = '';
        }
        if (manual) return;
        const body = value.slice(0, value.length - tail.length);
        let next = '';
        if ((sending || cfg.mode === 'live') && eligible(body) && !body.endsWith(cfg.text)) {
            next = suffix();
        }
        if (next !== tail) {
            tail = next;
            replaceEnd(body.length, next);
        }
    }

    function hint() {
        panel.querySelector('small').textContent = !cfg.enabled ? '已关闭' :
            !cfg.text.trim() ? '填写内容后生效。' :
            cfg.mode === 'live' ? '在光标处继续输入正文。手动改动末尾后，本条保留你的修改。' :
            '按酒馆原有方式发送时自动拼接，聊天记录显示完整消息。';
    }
    const pick = panel.querySelector('[data-pick]');
    const fields = [...panel.querySelectorAll('[data-key]')];
    function selectPreset(index, save = true) {
        cfg.active = cfg.presets[index] ? index : 0;
        const current = cfg.presets[cfg.active];
        cfg.text = current.text;
        cfg.separator = current.separator;
        pick.replaceChildren(...cfg.presets.map((p, i) => new Option(p.name, String(i))));
        pick.value = String(cfg.active);
        for (const f of fields) {
            const key = f.dataset.key;
            f[key === 'enabled' ? 'checked' : 'value'] = cfg[key];
        }
        panel.querySelector('[data-op="remove"]').disabled = cfg.presets.length === 1;
        hint();
        if (save) {
            sync();
            ctx.saveSettingsDebounced();
        }
    }
    pick.addEventListener('change', () => selectPreset(Number(pick.value)));
    for (const btn of panel.querySelectorAll('[data-op]')) {
        Object.assign(btn.style, {width:'100%', minHeight:'44px', margin:'0', padding:'2px'});
        btn.addEventListener('click', () => {
            const op = btn.dataset.op;
            const list = cfg.presets;
            const item = list[cfg.active];
            if (op === 'remove') {
                if (list.length < 2 || !confirm('确认删除预设「' + item.name + '」及其内容？')) return;
                list.splice(cfg.active, 1);
                selectPreset(Math.min(cfg.active, list.length - 1));
                return;
            }
            const name = prompt('预设名称', op === 'rename' ? item.name : op === 'copy' ? item.name + ' 副本' : '')?.trim();
            if (!name || (op === 'rename' && name === item.name)) return;
            if (list.some(p => p.name === name)) return alert('已有同名预设，请换个名称。');
            if (op === 'rename') {
                item.name = name;
                selectPreset(cfg.active);
                return;
            }
            list.push({ name, text: op === 'copy' ? item.text : '', separator: item.separator });
            selectPreset(list.length - 1);
        });
    }
    selectPreset(cfg.active, false);
    for (const field of fields) {
        const key = field.dataset.key;
        const prop = key === 'enabled' ? 'checked' : 'value';

        field.addEventListener('input', () => {
            cfg[key] = field[prop];
            if (key === 'text' || key === 'separator') cfg.presets[cfg.active][key] = cfg[key];
            hint();
            sync();
            ctx.saveSettingsDebounced();
        });
    }
    hint();
    box.addEventListener('compositionstart', () => { composing = true; });
    box.addEventListener('compositionend', () => { composing = false; sync(); });
    let whole = false;
    box.addEventListener('beforeinput', () => {
        whole = box.selectionStart === 0 && box.selectionEnd === box.value.length;
    });
    box.addEventListener('input', e => {
        if (writing || e.isComposing || composing) return;
        if (whole) {
            tail = ''; manual = false;
        }
        whole = false;
        sync();
    });
    ctx.eventSource.on(ctx.eventTypes.GENERATION_STARTED, (type, options, dryRun) => {
        if (type === 'normal' && !dryRun && !options?.automatic_trigger) sync(true);
    });
    ctx.eventSource.on(ctx.eventTypes.CHAT_CHANGED, () => {
        tail = ''; manual = false; composing = false;
    });
})();
