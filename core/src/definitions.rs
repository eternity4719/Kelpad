//! 跳到定义:不用语言服务,按名字用正则认各语言的定义写法,点的那一下现搜,不常驻、不建索引。
//! 局部变量、参数看缩进判断作用域,取最近的一个;别的文件里只认成员和顶层的定义。
//! 不懂类型:同名的方法有几个就列几个,依赖库里的找不到。

use crate::files::{decode_text, is_binary, walker};
use regex::Regex;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

const MAX_DEFS: usize = 200;
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_LINE: usize = 2000;

#[derive(Serialize, Debug)]
pub struct Definition {
    /// 完整路径
    path: String,
    line: usize,
    /// UTF-16,和编辑器一致
    col: usize,
    len: usize,
    text: String,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
enum Lang {
    Kotlin,
    Scala,
    Groovy,
    Java,
    CSharp,
    C,
    Js,
    Rust,
    Go,
    Python,
    Lua,
    Shell,
}

impl Lang {
    fn of(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_lowercase();
        Some(match ext.as_str() {
            "kt" | "kts" => Self::Kotlin,
            "scala" => Self::Scala,
            "groovy" | "gradle" => Self::Groovy,
            "java" => Self::Java,
            "cs" => Self::CSharp,
            "c" | "h" | "cpp" | "cc" | "hpp" => Self::C,
            "js" | "jsx" | "mjs" | "cjs" | "ts" | "tsx" | "mts" | "cts" | "vue" => Self::Js,
            "rs" => Self::Rust,
            "go" => Self::Go,
            "py" => Self::Python,
            "lua" => Self::Lua,
            "sh" | "bash" => Self::Shell,
            _ => return None,
        })
    }

    /// 互相调得到的语言一起搜(Kotlin 里点 Java 的类)
    fn related(self, other: Self) -> bool {
        const JVM: [Lang; 4] = [Lang::Kotlin, Lang::Scala, Lang::Groovy, Lang::Java];
        self == other || (JVM.contains(&self) && JVM.contains(&other))
    }
}

/// 这条写法在哪算数
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Scope {
    /// 函数、类这类声明,在哪都算
    Decl,
    /// 接口、类里面不带关键字的方法,外面一层得是类型
    MemberDecl,
    /// 变量:本文件按作用域找,别的文件只认成员和顶层的
    Var,
    /// 不带关键字的字段(`name: string`),外面一层得是类型
    Field,
    /// 枚举值,外面一层得是枚举
    EnumItem,
    /// 参数、循环变量:只在它自己那一块里面算数
    Param,
    /// 参数一行一个的写法,外面一层得以 `(` 结尾
    ParamLine,
    /// 在哪赋值都算成员(Python 的 `self.x = …`)
    SelfField,
}

impl Scope {
    fn is_decl(self) -> bool {
        matches!(self, Self::Decl | Self::MemberDecl | Self::EnumItem)
    }
}

/// 各语言的定义写法。`{n}` 是要找的名字;`(?P<t>…)` 是「类型 名字」写法里的类型,里面有关键字的不算(见 bad_type)
fn rules(lang: Lang) -> Vec<(Scope, &'static str)> {
    use Scope::*;
    // 「类型 名字」:Java、C#、C / C++、Groovy
    const TYPED: [(Scope, &str); 8] = [
        (Decl, r"\b(?:class|interface|enum|record|struct|union|namespace|trait)\s+(?:class\s+)?{n}\s*(?:[<:{(]|$|extends\b|implements\b|final\b|permits\b)"),
        (Decl, r"^\s*(?P<t>[\w@.<>\[\],?&*:\s]*[\w>\]*&:?])(?:[\s*&]+|::~?){n}\s*(?:<[^()]*>\s*)?\("),
        (Var, r"^\s*(?P<t>[\w@.<>\[\],?&*:\s]*[\w>\]*&?])[\s*&]+{n}\s*(?:\[[^\]]*\]\s*)*(?:=(?:[^=]|$)|[;,{])"),
        (EnumItem, r"^\s*{n}\s*(?:[,;({=]|$)"),
        (Param, r"[(,]\s*(?:final\s+|const\s+|ref\s+|out\s+|this\s+|@\w+\s+)*(?P<t>[\w.:\[\]?]+(?:<[^()]*>)?(?:\[\]|\.\.\.)*)[\s*&]+{n}\s*(?:[,):=\[]|$)"),
        (Param, r"\binstanceof\s+(?:final\s+)?[\w.<>?]+\s+{n}"),
        (Param, r"(?:^|[\s(,=]){n}\s*(?:->|=>)"),
        (Param, r"[(,]\s*{n}\s*(?:,[^()]*)?\)\s*(?:->|=>)"),
    ];
    let mut out: Vec<(Scope, &'static str)> = match lang {
        Lang::Kotlin => vec![
            (Decl, r"\bfun\s+(?:[^(=]*[\s.>])?{n}\s*\("),
            (Decl, r"\b(?:class|interface|object|typealias)\s+{n}"),
            (EnumItem, r"^\s*{n}\s*(?:[,;({]|$)"),
            // 后面跟着点号的是扩展属性的接收者(`val Location.isDeep`),不是名字
            (Var, r"\b(?:val|var)\s+(?:[\w.<>?,*\s]*[.>]\s*)?{n}\s*(?:[^.?<\s]|$)"),
            (Var, r"\b(?:val|var)\s*\([^)]*{n}[^)]*\)\s*="),
            (Param, r"{n}\s*:(?:[^:]|$)"),
            (Param, r"\bfor\s*\([^)]*?{n}[^)]*?\sin\s"),
            (Param, r"[{(,]\s*{n}\s*(?::[^{}]+?|,[^{}]*?|\)\s*)?->"),
        ],
        Lang::Scala => vec![
            (Decl, r"\bdef\s+{n}"),
            (Decl, r"\b(?:class|object|trait|type|enum)\s+{n}"),
            (Var, r"\b(?:val|var)\s+{n}"),
            (Param, r"{n}\s*:(?:[^:]|$)"),
            (Param, r"{n}\s*(?:=>|<-)"),
        ],
        Lang::Groovy => vec![(Decl, r"\bdef\s+{n}\s*\("), (Var, r"\bdef\s+{n}")],
        Lang::Java | Lang::CSharp => vec![],
        Lang::C => vec![
            (Decl, r"^\s*#\s*define\s+{n}"),
            (Decl, r"\btypedef\b.*[\s*&]{n}\s*(?:\[[^\]]*\])?\s*;"),
            (Decl, r"^\s*\}\s*{n}\s*;"),
            (Decl, r"\busing\s+{n}\s*="),
        ],
        Lang::Js => vec![
            (Decl, r"\bfunction\s*\*?\s*{n}"),
            (Decl, r"\b(?:class|interface|enum|namespace)\s+{n}"),
            (Decl, r"\btype\s+{n}\s*[<=]"),
            (MemberDecl, r"^\s*(?:(?:public|private|protected|static|async|override|abstract|get|set|declare)\s+)*[#*]?{n}\s*\??\s*(?:<[^>]*>)?\("),
            (EnumItem, r"^\s*{n}\s*(?:[,=]|$)"),
            (Var, r"\b(?:const|let|var)\s+{n}"),
            (Var, r"\b(?:const|let|var)\s*[\[{][^=]*{n}[^=]*[\]}]\s*(?::[^=]+)?="),
            (Field, r"^\s*(?:(?:public|private|protected|static|readonly|override|abstract|declare)\s+)*#?{n}\s*[?!]?\s*[:=;]"),
            (Param, r"\bfunction\b[^(]*\([^)]*{n}"),
            (Param, r"\([^()]*{n}[^()]*\)\s*(?::[^=]+)?=>"),
            (Param, r"{n}\s*=>"),
            (Param, r"\bcatch\s*\(\s*{n}"),
            (Param, r"^\s*(?P<t>(?:\w+\s+)*[#*]?\w+)\s*\([^)]*{n}[^)]*\)\s*(?::[^{]+)?\{\s*$"),
            (ParamLine, r"^\s*(?:(?:public|private|protected|readonly)\s+)*{n}\s*\??\s*:"),
        ],
        Lang::Rust => vec![
            (Decl, r"\bfn\s+{n}"),
            (Decl, r"\b(?:struct|enum|trait|union|type|mod)\s+{n}"),
            (Decl, r"\bmacro_rules!\s*{n}"),
            (EnumItem, r"^\s*{n}\s*(?:[,({=]|$)"),
            (Var, r"\b(?:const|static)\s+(?:mut\s+)?{n}\s*:"),
            (Var, r"\blet\s+(?:mut\s+)?{n}"),
            (Param, r"\blet\s[^=]*[\s(&{,\[]{n}[^=]*="),
            (Field, r"^\s*(?:pub(?:\([^)]*\))?\s+)?{n}\s*:(?:[^:]|$)"),
            (Param, r"[(,]\s*(?:mut\s+)?{n}\s*:(?:[^:]|$)"),
            (Param, r"\|[^|]*{n}[^|]*\|"),
            (Param, r"\bfor\s+[^{]*?{n}[^{]*?\sin\s"),
            (Param, r"[({,]\s*{n}\s*[,)}].*=>"),
            (ParamLine, r"^\s*(?:mut\s+)?{n}\s*:(?:[^:]|$)"),
        ],
        Lang::Go => vec![
            (Decl, r"\bfunc\s+(?:\([^)]*\)\s*)?{n}\s*[(\[]"),
            (Decl, r"\btype\s+{n}"),
            (MemberDecl, r"^\s*{n}\s*\("),
            (Var, r"\b(?:var|const)\s+{n}"),
            (Var, r"(?:^|[\s,]){n}\s*(?:,[\w\s,]*)?:="),
            (Field, r"^\s*{n}\s+[\w*\[(]"),
            (Field, r"^\s*{n}\s*(?:=|$)"),
            (Param, r"\bfunc\b.*[(,]\s*{n}\s*(?:,|\s[\w*\[.])"),
        ],
        Lang::Python => vec![
            (Decl, r"\b(?:def|class)\s+{n}"),
            (SelfField, r"\bself\.{n}\s*(?::[^=]+)?=(?:[^=]|$)"),
            (Var, r"^\s*{n}\s*(?::[^=]+)?=(?:[^=]|$)"),
            (Field, r"^\s*{n}\s*:"),
            (Param, r"\bdef\s[^(]*\(.*{n}"),
            (Param, r"\bfor\s+[^:]*?{n}[^:]*?\sin\s"),
            (Param, r"\bas\s+{n}\s*:"),
            (Param, r"\blambda\b[^:]*{n}[^:]*:"),
            (ParamLine, r"^\s*\*{0,2}{n}\s*(?:[:=,]|$)"),
        ],
        Lang::Lua => vec![
            (Decl, r"\bfunction\s+(?:[\w.]+[.:])?{n}"),
            (Decl, r"{n}\s*=\s*function\b"),
            (Var, r"\blocal\s+(?:[\w\s,]*,\s*)?{n}"),
            (Var, r"^{n}\s*="),
            (Param, r"\bfunction\b[^(]*\([^)]*{n}"),
            (Param, r"\bfor\s+[^=]*?{n}[^=]*?(?:=|\sin\s)"),
        ],
        Lang::Shell => vec![
            (Decl, r"^\s*(?:function\s+)?{n}\s*\(\s*\)"),
            (Decl, r"\bfunction\s+{n}"),
            (Var, r"^\s*(?:(?:export|local|readonly|declare)\s+(?:-\w+\s+)*)?{n}="),
        ],
    };
    if matches!(lang, Lang::Java | Lang::CSharp | Lang::C | Lang::Groovy) {
        out.extend(TYPED);
    }
    out
}

/// 「类型 名字」里的「类型」其实是语句(`return x;`、`new Foo(`),或者只有修饰符(构造函数,类本身已经算一处了)
fn bad_type(t: &str) -> bool {
    const STATEMENT: [&str; 31] = [
        "return", "new", "else", "throw", "throws", "await", "yield", "goto", "case", "delete", "typeof", "sizeof", "in", "is", "not", "and", "or",
        "if", "while", "for", "switch", "catch", "import", "package", "using", "class", "interface", "enum", "extends", "implements", "function",
    ];
    const MODIFIER: [&str; 11] =
        ["public", "private", "protected", "internal", "static", "final", "abstract", "async", "override", "virtual", "explicit"];
    words(t).any(|w| STATEMENT.contains(&w)) || words(t).all(|w| MODIFIER.contains(&w))
}

/// 参数列表里的这个名字其实是类型标注、默认值、`a.b` 的一截(`(p: Props)`、`(n = size)`),不是参数名
fn not_param(before: &str, after: &str) -> bool {
    let b = before.trim_end();
    let a = after.trim_start();
    // `onClick = e => …`、`{ map: x => … }` 前面是等号冒号,但确实是参数;`(x): Foo => …` 是返回类型
    if a.starts_with("=>") || a.starts_with("->") {
        return b.ends_with("):");
    }
    b.ends_with([':', '.', '=', '<']) || before.ends_with(" | ")
}

struct Rules(Vec<(Scope, Regex)>);

impl Rules {
    fn new(lang: Lang, name: &str) -> Self {
        // 名字两头是字母数字时才能加 \b($ 开头的加了反而匹配不上)
        let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
        let left = if word(name.chars().next()) { r"\b" } else { "" };
        let right = if word(name.chars().last()) { r"\b" } else { "" };
        let n = format!("{left}(?P<n>{}){right}", regex::escape(name));
        Self(rules(lang).into_iter().filter_map(|(s, p)| Some((s, Regex::new(&p.replace("{n}", &n)).ok()?))).collect())
    }
}

/// 一处定义:行号(从 0 数)、名字在行里的字节位置
#[derive(Clone, Debug)]
struct Found {
    scope: Scope,
    line: usize,
    at: usize,
}

/// 类型(类、接口、结构体……)的开头那行,Go 的 `const (`、`var (` 分组也算
static TYPE_HEAD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:^|\s)(?:class|interface|object|enum|struct|trait|impl|namespace|record|union|mod|type|extern)(?:[\s<{]|$)|^\s*(?:var|const)\s*\(\s*$").unwrap()
});
static ENUM_HEAD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:^|\s)enum\s").unwrap());

/// 一个文件拆成行,按缩进看每行外面包着什么
struct Source<'a> {
    lines: Vec<&'a str>,
}

impl<'a> Source<'a> {
    fn new(text: &'a str) -> Self {
        Self { lines: text.lines().collect() }
    }

    fn indent(&self, i: usize) -> usize {
        self.lines[i].chars().take_while(|c| c.is_whitespace()).map(|c| if c == '\t' { 4 } else { 1 }).sum()
    }

    /// 看缩进时跳过的行:空行、注释、预处理、注解属性,`) : Bar {` 这类接着上一句的,C++ 的 `public:`
    fn skip(&self, i: usize) -> bool {
        let s = self.lines[i].trim();
        s.is_empty()
            || s.starts_with([')', ']', '{', '#', '*'])
            || s.starts_with("//")
            || s.starts_with("/*")
            || s.starts_with("where")
            || ["public:", "private:", "protected:"].contains(&s)
    }

    /// 包着这一行的那行(往上第一行缩进更浅的)
    fn parent(&self, i: usize) -> Option<usize> {
        let ind = self.indent(i);
        if ind == 0 {
            return None;
        }
        (0..i).rev().find(|&j| !self.skip(j) && !self.lines[j].trim_start().starts_with('}') && self.indent(j) < ind)
    }

    /// 参数一行一个写的:外面那行(`fun f(`)以左括号结尾
    fn open_paren(&self, i: usize) -> Option<usize> {
        self.parent(i).filter(|&p| self.lines[p].trim_end().ends_with('('))
    }

    fn parent_is(&self, i: usize, head: &Regex) -> bool {
        self.parent(i).is_some_and(|p| head.is_match(self.lines[p]))
    }

    /// 顶层的,或者直接在类型里面的
    fn is_member(&self, i: usize) -> bool {
        self.parent(i).is_none_or(|p| TYPE_HEAD.is_match(self.lines[p]))
    }

    /// 外面任意一层提到了这个名字(`impl Foo`、`object Foo`)
    fn inside(&self, i: usize, name: &str) -> bool {
        let mut at = self.parent(i);
        while let Some(p) = at {
            if TYPE_HEAD.is_match(self.lines[p]) && words(self.lines[p]).any(|w| w == name) {
                return true;
            }
            at = self.parent(p);
        }
        false
    }

    /// 在第 line 行能不能用到这个变量 / 参数
    fn in_scope(&self, d: &Found, line: usize) -> bool {
        if d.line > line {
            return false;
        }
        let param = matches!(d.scope, Scope::Param | Scope::ParamLine);
        if d.line == line {
            // `val x = x`:右边的 x 不是左边那个
            return param;
        }
        // 参数一行一个写的,作用域看 `fun f(` 那行
        let (base, strict) = match self.open_paren(d.line) {
            Some(p) => (self.indent(p), true),
            None => (self.indent(d.line), param),
        };
        (d.line + 1..=line).filter(|&i| !self.skip(i)).all(|i| if strict { self.indent(i) > base } else { self.indent(i) >= base })
    }

    fn scan(&self, rules: &Rules, name: &str) -> Vec<Found> {
        let mut out: Vec<Found> = Vec::new();
        for (line, s) in self.lines.iter().enumerate() {
            // 太长的行是压缩过的 js,跳过去也没法看,正则还慢
            if s.len() > MAX_LINE || !s.contains(name) {
                continue;
            }
            let trimmed = s.trim_start();
            if ["//", "/*", "* ", "# ", "-- "].iter().any(|c| trimmed.starts_with(c)) {
                continue;
            }
            for (scope, re) in &rules.0 {
                for c in re.captures_iter(s) {
                    let Some(n) = c.name("n") else { continue };
                    if c.name("t").is_some_and(|t| bad_type(t.as_str())) || (*scope == Scope::Param && not_param(&s[..n.start()], &s[n.end()..])) {
                        continue;
                    }
                    let fits = match scope {
                        Scope::MemberDecl | Scope::Field => self.parent_is(line, &TYPE_HEAD),
                        Scope::EnumItem => self.parent_is(line, &ENUM_HEAD),
                        Scope::ParamLine => self.open_paren(line).is_some(),
                        _ => true,
                    };
                    // 同一处中了几条规则只算排在前面的
                    if fits && !out.iter().any(|d| d.line == line && d.at == n.start()) {
                        out.push(Found { scope: *scope, line, at: n.start() });
                    }
                }
            }
        }
        out
    }

    fn definition(&self, path: &Path, d: &Found, name: &str) -> Definition {
        let line = self.lines[d.line];
        Definition {
            path: path.to_string_lossy().into_owned(),
            line: d.line + 1,
            col: line[..d.at].encode_utf16().count(),
            len: name.encode_utf16().count(),
            text: line.chars().take(300).collect(),
        }
    }
}

fn words(s: &str) -> impl Iterator<Item = &str> {
    s.split(|c: char| !(c.is_alphanumeric() || c == '_')).filter(|w| !w.is_empty())
}

/// 名字前面是什么:单独用、自己的(`this.x`)、别的东西的(`foo.x`、`Foo::x`,带上前面那个名字)
#[derive(PartialEq, Debug)]
enum Receiver<'a> {
    None,
    Own,
    Other(&'a str),
}

fn receiver(before: &str) -> Receiver<'_> {
    let s = before.trim_end();
    if s.ends_with("..") {
        return Receiver::None;
    }
    let Some(s) = s.strip_suffix("::").or_else(|| s.strip_suffix("->")).or_else(|| s.strip_suffix('.')) else {
        return Receiver::None;
    };
    let s = s.trim_end_matches(['?', '!']).trim_end();
    let from = s.char_indices().rev().take_while(|(_, c)| c.is_alphanumeric() || *c == '_').last().map_or(s.len(), |(i, _)| i);
    match &s[from..] {
        "this" | "self" | "Self" | "super" | "cls" => Receiver::Own,
        name => Receiver::Other(name),
    }
}

fn read(path: &Path) -> Option<String> {
    if fs::metadata(path).ok()?.len() > MAX_FILE_BYTES {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    if is_binary(&bytes) {
        return None;
    }
    Some(decode_text(&bytes).0)
}

/// UTF-16 列号 → 行里的字节位置
fn byte_at(line: &str, col: usize) -> usize {
    let mut n = 0;
    for (i, c) in line.char_indices() {
        if n >= col {
            return i;
        }
        n += c.len_utf16();
    }
    line.len()
}

/// 找 name 的定义。file 是点的那个文件(完整路径),line 从 1 数,col 是名字开头的 UTF-16 列号。
/// 点的就是定义本身、或者这种文件认不了,返回空(界面改成全项目搜索)
pub fn find(root: &str, file: &str, name: &str, line: usize, col: usize) -> Vec<Definition> {
    let file = Path::new(file);
    let Some(lang) = Lang::of(file) else {
        return Vec::new();
    };
    let Some(text) = read(file) else {
        return Vec::new();
    };
    let src = Source::new(&text);
    let line = line.saturating_sub(1);
    let Some(clicked) = src.lines.get(line) else {
        return Vec::new();
    };
    let at = byte_at(clicked, col);
    let recv = receiver(&clicked[..at]);
    let rest = clicked.get(at + name.len()..).unwrap_or("").trim_start();
    let call = rest.starts_with('(') || rest.starts_with("!(");

    let mut compiled = HashMap::from([(lang, Rules::new(lang, name))]);
    let here = src.scan(&compiled[&lang], name);
    if here.iter().any(|d| d.line == line && d.at == at) {
        return Vec::new();
    }
    if !matches!(recv, Receiver::Other(_)) {
        let local = pick_here(&src, &here, line, call, recv == Receiver::Own);
        if !local.is_empty() {
            return local.iter().map(|d| src.definition(file, d, name)).collect();
        }
    }

    // 全项目:只留别的文件看得到的。所在的类型、文件名和点号前面那个名字对得上的优先
    let owner = match recv {
        Receiver::Other(o) if !o.is_empty() => Some(o),
        _ => None,
    };
    // Kotlin 的 `foo.bar` 后面没括号就是属性,同名的函数不算(库里的属性常和项目里的函数重名)
    let property = lang == Lang::Kotlin && !call && clicked[..at].ends_with('.');
    let mut decls: Vec<(bool, Definition)> = Vec::new();
    let mut vars: Vec<(bool, Definition)> = Vec::new();
    let mut collect = |path: &Path, src: &Source, found: &[Found]| {
        let stem_match = owner.is_some_and(|o| path.file_stem().is_some_and(|s| s == o));
        for d in found {
            let visible = match d.scope {
                Scope::Var => src.is_member(d.line),
                Scope::Param | Scope::ParamLine => false,
                _ => true,
            };
            if !visible || (property && src.lines[d.line][..d.at].contains("fun ")) {
                continue;
            }
            let owned = stem_match || owner.is_some_and(|o| src.inside(d.line, o));
            let list = if d.scope.is_decl() { &mut decls } else { &mut vars };
            if list.len() < MAX_DEFS {
                list.push((owned, src.definition(path, d, name)));
            }
        }
    };
    collect(file, &src, &here);
    for path in project_files(root, lang) {
        if path == file {
            continue;
        }
        let Some(text) = read(&path).filter(|t| t.contains(name)) else {
            continue;
        };
        let Some(other) = Lang::of(&path) else {
            continue;
        };
        let rules = compiled.entry(other).or_insert_with(|| Rules::new(other, name));
        let src = Source::new(&text);
        collect(&path, &src, &src.scan(rules, name));
    }

    // 后面跟着括号的先认函数和类;`foo.bar` 先认字段;单独一个名字两样都可能
    let mut all = if call {
        if decls.is_empty() { vars } else { decls }
    } else if owner.is_some() {
        if vars.is_empty() { decls } else { vars }
    } else {
        decls.extend(vars);
        decls
    };
    if all.iter().any(|(owned, _)| *owned) {
        all.retain(|(owned, _)| *owned);
    }
    all.truncate(MAX_DEFS);
    all.into_iter().map(|(_, d)| d).collect()
}

/// 本文件里的定义:作用域里最近的变量 / 参数,没有再看成员和顶层的;调用优先认函数。own = `this.x`,不看局部变量
fn pick_here(src: &Source, here: &[Found], line: usize, call: bool, own: bool) -> Vec<Found> {
    let decls: Vec<Found> = here.iter().filter(|d| d.scope.is_decl()).cloned().collect();
    if call && !decls.is_empty() {
        return decls;
    }
    let vars = || here.iter().filter(|d| !d.scope.is_decl());
    if !own
        && let Some(d) = vars().filter(|d| !matches!(d.scope, Scope::Field | Scope::SelfField) && src.in_scope(d, line)).next_back()
    {
        return vec![d.clone()];
    }
    let member = vars().find(|d| match d.scope {
        Scope::Field | Scope::SelfField => own,
        Scope::Var => src.is_member(d.line),
        _ => false,
    });
    match member {
        Some(d) => vec![d.clone()],
        None => decls,
    }
}

fn project_files(root: &str, lang: Lang) -> impl Iterator<Item = PathBuf> {
    walker(root)
        .build()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_some_and(|t| t.is_file()))
        .map(|e| e.into_path())
        .filter(move |p| Lang::of(p).is_some_and(|l| l.related(lang)))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 建一个临时项目;名字各测试不同,并行跑不打架
    struct Project(PathBuf);

    impl Project {
        fn new(id: &str, files: &[(&str, &str)]) -> Self {
            let dir = std::env::temp_dir().join(format!("kelpad-defs-{}-{id}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            for (name, text) in files {
                fs::write(dir.join(name), text).unwrap();
            }
            Self(dir)
        }

        /// 点 file 里第 line 行的第 nth 个(从 0 数)name,返回「文件:行」
        fn go(&self, file: &str, line: usize, name: &str, nth: usize) -> Vec<String> {
            let path = self.0.join(file);
            let text = fs::read_to_string(&path).unwrap();
            let row = text.lines().nth(line - 1).unwrap();
            let at = row.match_indices(name).nth(nth).unwrap().0;
            let col = row[..at].encode_utf16().count();
            find(self.0.to_str().unwrap(), path.to_str().unwrap(), name, line, col)
                .iter()
                .map(|d| format!("{}:{}", Path::new(&d.path).file_name().unwrap().to_str().unwrap(), d.line))
                .collect()
        }
    }

    impl Drop for Project {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    const NONE: [&str; 0] = [];

    #[test]
    fn kotlin() {
        let p = Project::new(
            "kotlin",
            &[
                (
                    "A.kt",
                    "class A(\n    val owner: String,\n) : Base() {\n    val size = 1\n\n    fun first(item: Int) {\n        val x = item\n        println(x)\n    }\n\n    fun second(\n        item: Int,\n    ) {\n        val x = item\n        list.forEach { row -> use(row, x, size, owner) }\n        helper(this.size)\n        Pills.eat(\"中文\", item)\n        \"a\".bukkit\n        Legacy()\n    }\n}\n",
                ),
                ("B.kt", "fun helper(n: Int) {\n    val size = n\n}\n\nval String.bukkit: String\n    get() = this\n\nobject Pills {\n    fun eat() {}\n}\n\nobject Food {\n    fun eat() {}\n}\n\nval last = entity.helper\n"),
                ("Legacy.java", "public class Legacy {\n    public Legacy() {\n    }\n}\n"),
            ],
        );
        assert_eq!(p.go("A.kt", 7, "item", 0), ["A.kt:6"]);
        assert_eq!(p.go("A.kt", 8, "x", 0), ["A.kt:7"]);
        assert_eq!(p.go("A.kt", 14, "item", 0), ["A.kt:12"]);
        assert_eq!(p.go("A.kt", 15, "row", 1), ["A.kt:15"]);
        assert_eq!(p.go("A.kt", 15, "x", 0), ["A.kt:14"]);
        assert_eq!(p.go("A.kt", 15, "size", 0), ["A.kt:4"]);
        assert_eq!(p.go("A.kt", 15, "owner", 0), ["A.kt:2"]);
        assert_eq!(p.go("A.kt", 16, "helper", 0), ["B.kt:1"]);
        assert_eq!(p.go("A.kt", 16, "size", 0), ["A.kt:4"]);
        // 点号前面的名字对得上的优先
        assert_eq!(p.go("A.kt", 17, "eat", 0), ["B.kt:9"]);
        assert_eq!(p.go("A.kt", 17, "item", 0), ["A.kt:12"]);
        assert_eq!(p.go("A.kt", 18, "bukkit", 0), ["B.kt:5"]);
        // 跨到 Java,构造函数不另算一处
        assert_eq!(p.go("A.kt", 19, "Legacy", 0), ["Legacy.java:1"]);
        // 点定义本身:空,界面改成搜索
        assert_eq!(p.go("A.kt", 6, "first", 0), NONE);
        assert_eq!(p.go("B.kt", 16, "helper", 0), NONE);
        // 扩展属性的接收者不算定义
        assert_eq!(p.go("A.kt", 2, "String", 0), NONE);
    }

    #[test]
    fn java() {
        let p = Project::new(
            "java",
            &[
                (
                    "A.java",
                    "public class A extends Base {\n    private final List<String> names = new ArrayList<>();\n\n    public int count(String key) {\n        int total = names.size();\n        for (String name : names) {\n            total += name.length() + key.length();\n        }\n        return total;\n    }\n\n    void run() {\n        B b = new B();\n        b.start(count(\"x\"));\n        return;\n    }\n}\n",
                ),
                ("B.java", "class B {\n    void start(int n) {\n        return start(n);\n    }\n}\n"),
            ],
        );
        assert_eq!(p.go("A.java", 5, "names", 0), ["A.java:2"]);
        assert_eq!(p.go("A.java", 7, "name", 0), ["A.java:6"]);
        assert_eq!(p.go("A.java", 7, "key", 0), ["A.java:4"]);
        assert_eq!(p.go("A.java", 9, "total", 0), ["A.java:5"]);
        assert_eq!(p.go("A.java", 13, "B", 1), ["B.java:1"]);
        assert_eq!(p.go("A.java", 14, "count", 0), ["A.java:4"]);
        assert_eq!(p.go("A.java", 14, "start", 0), ["B.java:2"]);
    }

    #[test]
    fn typescript() {
        let p = Project::new(
            "ts",
            &[
                (
                    "a.tsx",
                    "import { load, type Props } from \"./b\";\n\nexport function View({ root, path }: Props) {\n  const [value, setValue] = useState(0);\n  const go = async (id: number) => {\n    setValue(id);\n    load(root, value);\n  };\n  return <Item onClick={go} path={path} />;\n}\n",
                ),
                (
                    "b.ts",
                    "export type Props = {\n  root: string;\n  path: string;\n};\n\nexport const load = (root: string) => {\n  const go = 1;\n  return { root: go };\n};\n\nclass Item {\n  name = \"\";\n  show(p: Props) {\n    return p.root + this.name;\n  }\n}\n",
                ),
            ],
        );
        assert_eq!(p.go("a.tsx", 1, "load", 0), ["b.ts:6"]);
        assert_eq!(p.go("a.tsx", 3, "Props", 0), ["b.ts:1"]);
        assert_eq!(p.go("a.tsx", 3, "path", 0), NONE);
        assert_eq!(p.go("a.tsx", 6, "setValue", 0), ["a.tsx:4"]);
        assert_eq!(p.go("a.tsx", 6, "id", 0), ["a.tsx:5"]);
        assert_eq!(p.go("a.tsx", 7, "root", 0), ["a.tsx:3"]);
        assert_eq!(p.go("a.tsx", 9, "go", 0), ["a.tsx:5"]);
        assert_eq!(p.go("a.tsx", 9, "Item", 0), ["b.ts:11"]);
        assert_eq!(p.go("b.ts", 14, "root", 0), ["b.ts:2"]);
        assert_eq!(p.go("b.ts", 14, "name", 0), ["b.ts:12"]);
    }

    #[test]
    fn rust() {
        let p = Project::new(
            "rust",
            &[
                (
                    "a.rs",
                    "use crate::b;\n\npub struct A {\n    size: usize,\n}\n\nimpl A {\n    pub fn new() -> Self {\n        Self { size: 0 }\n    }\n\n    fn run(&self, n: usize) -> Option<B> {\n        if let Some(x) = b::list(n) {\n            return Some(x);\n        }\n        let v = [1].iter().map(|k| k + self.size);\n        B::new(LIMIT);\n        Kind::Two;\n        None\n    }\n}\n",
                ),
                ("b.rs", "pub const LIMIT: usize = 1;\n\npub fn list(n: usize) {}\n\npub struct B;\n\nimpl B {\n    pub fn new(n: usize) -> Self {\n        B\n    }\n}\n\nenum Kind {\n    One,\n    Two,\n}\n"),
                ("c.rs", "fn list() {}\n"),
            ],
        );
        assert_eq!(p.go("a.rs", 13, "list", 0), ["b.rs:3"]);
        assert_eq!(p.go("a.rs", 13, "n", 0), ["a.rs:12"]);
        assert_eq!(p.go("a.rs", 14, "x", 0), ["a.rs:13"]);
        assert_eq!(p.go("a.rs", 16, "k", 1), ["a.rs:16"]);
        assert_eq!(p.go("a.rs", 16, "size", 0), ["a.rs:4"]);
        assert_eq!(p.go("a.rs", 17, "new", 0), ["b.rs:8"]);
        assert_eq!(p.go("a.rs", 17, "LIMIT", 0), ["b.rs:1"]);
        assert_eq!(p.go("a.rs", 18, "Two", 0), ["b.rs:15"]);
    }

    #[test]
    fn python_go_c() {
        let p = Project::new(
            "rest",
            &[
                (
                    "a.py",
                    "import b\n\nclass A(b.Base):\n    def __init__(self, name):\n        self.name = name\n\n    def show(self):\n        total = b.count(self.name)\n        for row in total:\n            print(row, total)\n",
                ),
                ("b.py", "LIMIT = 1\n\ndef count(n):\n    return n\n\nclass Base:\n    pass\n"),
                ("a.go", "package a\n\ntype Server struct {\n\tPort int\n}\n\nfunc (s *Server) Run(name string) error {\n\terr := start(name, s.Port)\n\treturn err\n}\n\nfunc start(n string, p int) error { return nil }\n"),
                ("a.h", "#define MAX 10\ntypedef struct node node_t;\nint add(int a, int b);\n"),
                ("a.c", "#include \"a.h\"\n\nint twice(int v)\n{\n    int r = add(v, MAX);\n    return r;\n}\n"),
            ],
        );
        assert_eq!(p.go("a.py", 3, "Base", 0), ["b.py:6"]);
        assert_eq!(p.go("a.py", 5, "name", 1), ["a.py:4"]);
        assert_eq!(p.go("a.py", 8, "count", 0), ["b.py:3"]);
        assert_eq!(p.go("a.py", 8, "name", 0), ["a.py:5"]);
        assert_eq!(p.go("a.py", 10, "row", 0), ["a.py:9"]);
        assert_eq!(p.go("a.py", 10, "total", 0), ["a.py:8"]);
        assert_eq!(p.go("a.go", 8, "start", 0), ["a.go:12"]);
        assert_eq!(p.go("a.go", 8, "name", 0), ["a.go:7"]);
        assert_eq!(p.go("a.go", 8, "Port", 0), ["a.go:4"]);
        assert_eq!(p.go("a.go", 9, "err", 0), ["a.go:8"]);
        assert_eq!(p.go("a.c", 5, "add", 0), ["a.h:3"]);
        assert_eq!(p.go("a.c", 5, "v", 0), ["a.c:3"]);
        assert_eq!(p.go("a.c", 5, "MAX", 0), ["a.h:1"]);
        assert_eq!(p.go("a.c", 6, "r", 1), ["a.c:5"]);
    }

    #[test]
    fn receivers() {
        assert_eq!(receiver("  foo("), Receiver::None);
        assert_eq!(receiver("0.."), Receiver::None);
        assert_eq!(receiver("this."), Receiver::Own);
        assert_eq!(receiver("a.item?."), Receiver::Other("item"));
        assert_eq!(receiver("Foo::"), Receiver::Other("Foo"));
        assert_eq!(receiver("    ."), Receiver::Other(""));
    }
}
