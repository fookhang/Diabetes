const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '../app/build/mobileAssets/AI');
const html = fs.readFileSync(path.join(root, 'adminAI.html'), 'utf8');
const elements = new Map();
class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
    }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); }
    replaceChildren() { this.children = []; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener(event, callback) { this[event] = callback; }
    querySelector(tag) { return new Element(tag); }
}
const get = id => {
    assert.ok(html.includes('id="' + id + '"'), id);
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
};
const history = new Map();
const calls = [];
const sections = ['基本信息','健康档案','生活计划','近七天打卡','已存建议'];
let online = true;
const page = {
    tailwind: {}, window: {}, crypto: require('node:crypto'),
    getUserInfo: () => ({username: online ? 'admin' : 'member'}),
    document: {getElementById: get, createElement: tag => new Element(tag)},
    localStorage: {getItem: key => history.get(key), setItem: (key, value) => history.set(key, value)},
    startLoading() {}, stopLoading() {},
    async fetchAdminAssistant(query) {
        calls.push(query);
        const header = {status:'查询成功', accountId:'1', accountName:'admin', sections};
        if (query.endsWith('健康档案')) return {...header,section:'健康档案',data:[{风险提示:'模拟档案'}]};
        if (query.endsWith('生活计划')) return {...header,section:'生活计划',data:[{标题:'示例早餐'},{标题:'示例午餐'}]};
        if (query.endsWith('已存建议')) return {...header,section:'已存建议',data:[]};
        return {...header,section:'基本信息',data:[{用户编号: 1, 用户名: 'admin', 头像: null}]};
    }
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/adminAI.js'), 'utf8'), page);
page.window.onload();
const submit = () => get('adminForm').submit({preventDefault() {}});
let pending;
get('btn').click = () => { pending = submit(); };
(async () => {
    get('adminQuery').value = '查询用户名为admin且密码为local-test-only的用户信息';
    await submit();
    assert.equal(calls.length, 0);
    assert.equal(history.size, 0);
    assert.equal(get('adminQuery').value, '');
    assert.equal(get('retryUsername').hidden, false);
    assert.equal(get('resultPanel').hidden, true);
    get('retryUsername').onclick();
    await pending;
    assert.deepEqual(calls, ['查询用户名为 admin 的用户信息']);
    assert.equal(history.size, 0);
    const container = get('dataTableContainer');
    assert.equal(get('resultPanel').hidden, false);
    assert.equal(container.children[0].tag, 'dl');
    assert.deepEqual(container.children[0].children.map(node => node.textContent),
        ['用户编号', '1', '用户名', 'admin', '头像', '未设置']);
    const tabs = get('accountSections');
    assert.equal(tabs.children.length, 5);
    await tabs.children[1].onclick();
    assert.equal(calls[1], '查询用户编号为 1 的健康档案');
    assert.equal(container.children[0].children[1].textContent, '模拟档案');
    await tabs.children[2].onclick();
    assert.equal(container.children.length, 2);
    assert.equal(container.children[1].tag, 'details');
    await tabs.children[4].onclick();
    assert.equal(container.children.length, 0);
    assert.equal(get('accountPanel').hidden, false);
    assert.equal(history.size, 0);
    online = false;
    await tabs.children[1].onclick();
    assert.equal(calls.length, 4);
    page.loadResult({data: [{id: 1, name: 'a'}, {name: 'b', id: 2}]});
    const table = container.children[0];
    assert.equal(table.tag, 'table');
    assert.deepEqual(table.children[1].children[1].children.map(node => node.textContent), ['2','b']);
    page.loadResult({data: []});
    assert.equal(container.children.length, 0);
    assert.equal(get('resultPanel').hidden, true);
    console.log('Admin: account navigation, privacy, password rejection and results passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
