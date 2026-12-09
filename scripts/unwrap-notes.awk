# Joins the lines of each paragraph and each list item of a Markdown file into one line, for a
# GitHub release, whose notes draw every line break as a break on the page. The changelog stays
# wrapped at 100 columns for reading in the repository.
#
#   awk -f scripts/unwrap-notes.awk notes.md
#
# A list item (`- `, `* `, `+ `, `1. ` or `1) ` at any indent) starts a line of its own and keeps
# its indent, and the lines under it join it. A line that ends in a hard break, two spaces or a
# backslash, ends its line. Blank lines, headings, rules, tables, quotes, HTML comments and fenced
# code blocks, everything between their fences included, are printed as they are.

# Prints the line being joined, if there is one.
function flush() {
    if (joined != "") print joined
    joined = ""
}

# Whether a line ends in a Markdown hard break, which keeps the break it marks.
function hard_break(line) {
    return line ~ /  $/ || line ~ /\\$/
}

{ sub(/\r$/, "") }

# Inside a fenced code block every line is kept, up to a fence of the same character at least as
# long as the one that opened it.
fence != "" {
    print
    if (match($0, /^ *(```+|~~~+) *$/)) {
        closing = $0
        gsub(/ /, "", closing)
        if (substr(closing, 1, 1) == substr(fence, 1, 1) && length(closing) >= length(fence))
            fence = ""
    }
    next
}

# Inside an HTML comment every line is kept, up to the one that closes it.
comment {
    print
    if (index($0, "-->")) comment = 0
    next
}

match($0, /^ *(```+|~~~+)/) {
    flush()
    print
    fence = substr($0, RSTART, RLENGTH)
    gsub(/ /, "", fence)
    next
}

/^ *<!--/ {
    flush()
    print
    if (!index(substr($0, index($0, "<!--") + 4), "-->")) comment = 1
    next
}

# Blank lines, headings, a heading's underline, tables, quotes and rules end what came before
# and stay as they are.
/^[ \t]*$/ || /^ *#+( |$)/ || /^ *=+ *$/ || /^ *[|>]/ ||
/^ *([-*_] *)([-*_] *)([-*_] *)+$/ {
    flush()
    print
    next
}

/^ *([-*+]|[0-9]+[.)])( |$)/ {
    flush()
    joined = $0
    if (hard_break($0)) flush()
    next
}

{
    if (joined == "") {
        joined = $0
    } else {
        line = $0
        sub(/^[ \t]+/, "", line)
        sub(/[ \t]+$/, "", joined)
        joined = joined " " line
    }
    if (hard_break($0)) flush()
}

END { flush() }
