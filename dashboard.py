"""
Agent Memory Layer — Dashboard

Streamlit UI that connects to the always-on memory agent over HTTP.
Visualizes memories, runs queries, uploads files, and supports optional API keys.

Usage:
    streamlit run dashboard.py
"""

import os
import time

import requests
import streamlit as st

DEFAULT_AGENT_URL = os.getenv("DASHBOARD_AGENT_URL", "http://localhost:8888")
DEFAULT_API_KEY = os.getenv("DASHBOARD_API_KEY", "")

UPLOAD_EXTENSIONS = [
    "txt", "md", "json", "csv", "log", "xml", "yaml", "yml",
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg",
    "mp3", "wav", "ogg", "flac", "m4a", "aac",
    "mp4", "webm", "mov", "avi", "mkv",
    "pdf",
]

SAMPLE_TEXTS = [
    {
        "title": "📰 AI Agents in Production",
        "text": (
            "Anthropic released a report showing that 62% of Claude usage is now "
            "code-related, with AI agents being the fastest growing category. "
            "Companies are deploying agents for customer support, code review, "
            "and data analysis. The key challenge remains reliability: agents "
            "fail silently and need human oversight loops."
        ),
    },
    {
        "title": "📧 Meeting Notes: Q1 Planning",
        "text": (
            "Discussed Q1 priorities: 1) Ship the new API by March 15, "
            "2) Hire two backend engineers, 3) Reduce inference costs by 40% "
            "by switching to smaller models for routing tasks. Sarah will lead "
            "the API project. Budget approved for $50k in cloud compute."
        ),
    },
    {
        "title": "📄 Research: Memory in LLM Systems",
        "text": (
            "Current approaches to LLM memory: 1) Vector databases with RAG: "
            "good for retrieval but no active processing. 2) Conversation "
            "summarization: loses detail over time. 3) Knowledge graphs: "
            "expensive to maintain. The gap: no system actively consolidates "
            "and connects information like human memory does."
        ),
    },
    {
        "title": "💡 Product Idea: Smart Inbox",
        "text": (
            "What if email had an AI layer that continuously reads, categorizes, "
            "and summarizes incoming mail? Not just filtering: actually understanding "
            "context across conversations. Competitors: Superhuman (fast UI, no AI "
            "summary), Shortwave (some AI, limited memory)."
        ),
    },
]


def ensure_session_defaults():
    if "agent_url" not in st.session_state:
        st.session_state.agent_url = DEFAULT_AGENT_URL
    if "api_key" not in st.session_state:
        st.session_state.api_key = DEFAULT_API_KEY


def build_headers(api_key: str):
    normalized_api_key = api_key.strip()
    if not normalized_api_key:
        return {}
    return {"X-API-Key": normalized_api_key}


def api_request(method: str, agent_url: str, api_key: str, path: str, *, show_errors: bool = True, **kwargs):
    try:
        response = requests.request(
            method=method,
            url=f"{agent_url.rstrip('/')}{path}",
            headers=build_headers(api_key),
            timeout=60,
            **kwargs,
        )
    except requests.RequestException as error:
        if show_errors:
            st.error(f"Agent not reachable: {error}")
        return None, None

    try:
        payload = response.json()
    except ValueError:
        payload = {"error": response.text}

    if response.status_code >= 400 and show_errors:
        st.error(payload.get("error", f"HTTP {response.status_code}"))

    return payload, response.status_code


def api_get(agent_url: str, api_key: str, path: str, *, show_errors: bool = True, params: dict | None = None):
    return api_request("GET", agent_url, api_key, path, show_errors=show_errors, params=params)


def api_post(agent_url: str, api_key: str, path: str, data: dict, *, show_errors: bool = True):
    return api_request("POST", agent_url, api_key, path, json=data, show_errors=show_errors)


def api_upload(agent_url: str, api_key: str, filename: str, content: bytes, *, show_errors: bool = True):
    files = {"file": (filename, content)}
    return api_request("POST", agent_url, api_key, "/ingest-file", files=files, show_errors=show_errors)


def render_memory_card(memory: dict):
    entities = memory.get("entities", [])
    topics = memory.get("topics", [])
    connections = memory.get("connections", [])
    importance = memory.get("importance", 0.5)

    border_color = "#4ade80" if importance >= 0.7 else "#fbbf24" if importance >= 0.4 else "#555"

    st.markdown(
        f"""<div style="border-left: 3px solid {border_color}; padding: 8px 16px;
        margin: 8px 0; background: rgba(255,255,255,0.02); border-radius: 0 8px 8px 0;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color: #ddd;">Memory #{memory['id']}</strong>
            <span style="font-size: 11px; color: #666;">{memory.get('created_at', '')[:16]}
            {' | ' + memory.get('source', '') if memory.get('source') else ''}</span>
        </div>
        <p style="color: #bbb; margin: 8px 0; font-size: 14px;">{memory['summary']}</p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            {''.join(f'<span style="background: rgba(139,92,246,0.15); color: #c4b5fd; padding: 2px 8px; border-radius: 12px; font-size: 11px;">{topic}</span>' for topic in topics)}
            {''.join(f'<span style="background: rgba(59,130,246,0.15); color: #93c5fd; padding: 2px 8px; border-radius: 12px; font-size: 11px;">{entity}</span>' for entity in entities[:5])}
        </div>
        {'<div style="margin-top: 6px; font-size: 11px; color: #666;">🔗 ' + str(len(connections)) + ' connections</div>' if connections else ''}
        </div>""",
        unsafe_allow_html=True,
    )


def render_status_sidebar(agent_url: str, api_key: str):
    stats, status_code = api_get(agent_url, api_key, "/status", show_errors=False)
    st.markdown("### ⚙️ Agent Status")

    if status_code == 200 and stats:
        st.markdown(
            '<div class="stat-card" style="margin-bottom:8px;"><div class="stat-number" '
            'style="color:#4ade80;">●</div><div class="stat-label">Agent Online</div></div>',
            unsafe_allow_html=True,
        )
        st.markdown("### 📊 Memory Stats")
        col1, col2 = st.columns(2)
        with col1:
            st.markdown(
                f'<div class="stat-card"><div class="stat-number">{stats.get("total_memories", 0)}</div>'
                '<div class="stat-label">Memories</div></div>',
                unsafe_allow_html=True,
            )
        with col2:
            st.markdown(
                f'<div class="stat-card"><div class="stat-number">{stats.get("unconsolidated", 0)}</div>'
                '<div class="stat-label">Pending</div></div>',
                unsafe_allow_html=True,
            )
        st.markdown(
            f'<div class="stat-card" style="margin-top:8px;"><div class="stat-number">{stats.get("consolidations", 0)}</div>'
            '<div class="stat-label">Consolidations</div></div>',
            unsafe_allow_html=True,
        )
        return

    if status_code == 401:
        st.markdown(
            '<div class="stat-card" style="margin-bottom:8px;"><div class="stat-number" '
            'style="color:#fbbf24;">●</div><div class="stat-label">API Key Required</div></div>',
            unsafe_allow_html=True,
        )
        st.info("填入有效的 `X-API-Key` 后才能查看当前用户数据。")
        return

    st.markdown(
        '<div class="stat-card" style="margin-bottom:8px;"><div class="stat-number" '
        'style="color:#ef4444;">●</div><div class="stat-label">Agent Offline</div></div>',
        unsafe_allow_html=True,
    )
    st.info("先启动 agent 服务，再检查 URL / API key 是否正确。")


def main():
    ensure_session_defaults()

    st.set_page_config(
        page_title="Always On Agent Memory Layer",
        page_icon="🧠",
        layout="wide",
        initial_sidebar_state="expanded",
    )

    st.markdown(
        """<style>
        .stApp { background-color: #0a0a0f; }
        .stMarkdown { color: #e8e8e8; }
        .stTextInput > div > div > input { background: #12121a; color: #e8e8e8; border-color: #222; }
        .stTextArea > div > div > textarea { background: #12121a; color: #e8e8e8; border-color: #222; }
        section[data-testid="stSidebar"] { background: #08080d; }
        .stat-card { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06);
            border-radius: 12px; padding: 16px; text-align: center; }
        .stat-number { font-size: 28px; font-weight: 700; color: #c4b5fd; }
        .stat-label { font-size: 11px; color: #666; text-transform: uppercase; letter-spacing: 0.1em; }
        </style>""",
        unsafe_allow_html=True,
    )

    with st.sidebar:
        st.markdown("### 🔐 Connection")
        st.text_input("Agent URL", key="agent_url")
        st.text_input("API Key", key="api_key", type="password")
        st.caption("Dashboard 现在只通过 HTTP API 与 agent 通信。")

        render_status_sidebar(st.session_state.agent_url, st.session_state.api_key)

        st.markdown("---")
        st.markdown(
            "<p style='text-align: center; color: #555; font-size: 11px; text-transform: uppercase; "
            "letter-spacing: 0.15em; margin-bottom: 12px;'>Powered by</p>",
            unsafe_allow_html=True,
        )
        logo_col1, logo_col2 = st.columns(2)
        with logo_col1:
            st.image("docs/Gemini_logo.png", use_container_width=True)
        with logo_col2:
            st.image("docs/adk_logo.png", width=90)
        st.caption(f"Endpoint: `{st.session_state.agent_url}`")

    st.markdown(
        """<div style="text-align: center; padding: 20px 0 10px;">
        <span style="font-size: 48px;">🧠</span>
        <h1 style="background: linear-gradient(to right, #c4b5fd, #93c5fd);
            -webkit-background-clip: text; -webkit-text-fill-color: transparent;
            font-size: 36px; margin: 8px 0 4px;">Always On Agent Memory Layer</h1>
        <p style="color: #666; font-size: 14px; max-width: 720px; margin: 0 auto;">
            Multi-user memory agent with API-key isolation, per-user inboxes, and HTTP-only dashboard access.<br>
            Built with <strong style="color: #93c5fd;">Google ADK</strong> + <strong style="color: #c4b5fd;">Gemini 3.1 Flash-Lite</strong>.
        </p>
        </div>""",
        unsafe_allow_html=True,
    )

    agent_url = st.session_state.agent_url
    api_key = st.session_state.api_key

    tab_ingest, tab_query, tab_memories = st.tabs(["📥 Ingest", "🔍 Query", "🧠 Memory Bank"])

    with tab_ingest:
        st.markdown("#### Feed information into memory")
        st.markdown(
            "<p style='color: #666; font-size: 13px;'>Paste text or upload files. "
            "Requests are scoped to the current authenticated user, or to `public` when API keys are disabled.</p>",
            unsafe_allow_html=True,
        )

        input_text = st.text_area(
            "Input",
            height=150,
            placeholder="Paste text here...",
            label_visibility="collapsed",
        )

        col_ingest, col_samples = st.columns([1, 1])
        with col_ingest:
            if st.button("⚡ Process into Memory", type="primary", use_container_width=True):
                if input_text.strip():
                    with st.spinner("IngestAgent processing..."):
                        started_at = time.time()
                        result, status_code = api_post(
                            agent_url,
                            api_key,
                            "/ingest",
                            {"text": input_text, "source": "dashboard"},
                        )
                        elapsed = time.time() - started_at
                    if status_code == 200 and result:
                        st.success(f"Processed in {elapsed:.1f}s")
                        st.markdown(result.get("response", ""))

        with col_samples:
            st.markdown("<p style='color: #555; font-size: 12px;'>Or try a sample:</p>", unsafe_allow_html=True)
            for sample in SAMPLE_TEXTS:
                if st.button(sample["title"], use_container_width=True):
                    with st.spinner("IngestAgent processing..."):
                        started_at = time.time()
                        result, status_code = api_post(
                            agent_url,
                            api_key,
                            "/ingest",
                            {"text": sample["text"], "source": sample["title"]},
                        )
                        elapsed = time.time() - started_at
                    if status_code == 200 and result:
                        st.success(f"**{sample['title']}** processed in {elapsed:.1f}s")
                        st.markdown(result.get("response", ""))

        st.markdown("---")
        st.markdown("#### 📎 Upload Files")
        st.markdown(
            "<p style='color: #666; font-size: 13px;'>Upload images, audio, video, PDFs, or text files. "
            "Files are sent to the authenticated user's inbox and processed immediately.</p>",
            unsafe_allow_html=True,
        )

        uploaded_files = st.file_uploader(
            "Drop files here",
            type=UPLOAD_EXTENSIONS,
            accept_multiple_files=True,
            label_visibility="collapsed",
        )

        if uploaded_files:
            for uploaded_file in uploaded_files:
                result, status_code = api_upload(
                    agent_url,
                    api_key,
                    uploaded_file.name,
                    uploaded_file.getvalue(),
                )
                if status_code == 200 and result:
                    st.success(f"Uploaded **{result.get('filename', uploaded_file.name)}** and processed it.")

        st.markdown("---")
        st.markdown(
            "#### 🔄 Consolidate Memories",
        )
        st.markdown(
            "<p style='color: #666; font-size: 13px;'>The <strong>ConsolidateAgent</strong> runs automatically every "
            "30 minutes per user. Trigger it manually here.</p>",
            unsafe_allow_html=True,
        )
        if st.button("🔄 Run Consolidation", use_container_width=True):
            with st.spinner("ConsolidateAgent processing..."):
                started_at = time.time()
                result, status_code = api_post(agent_url, api_key, "/consolidate", {})
                elapsed = time.time() - started_at
            if status_code == 200 and result:
                st.success(f"Consolidated in {elapsed:.1f}s")
                st.markdown(result.get("response", ""))

    with tab_query:
        st.markdown("#### Ask your memory anything")
        st.markdown(
            "<p style='color: #666; font-size: 13px;'>The <strong>QueryAgent</strong> only searches memories owned by "
            "the current API key.</p>",
            unsafe_allow_html=True,
        )

        question = st.text_input(
            "Question",
            placeholder="What do you know about AI agents?",
            label_visibility="collapsed",
        )

        sample_questions = [
            "What are the main themes across everything you remember?",
            "What connections do you see between different memories?",
            "What should I focus on based on what you know?",
            "Summarize everything in 3 bullet points.",
        ]
        columns = st.columns(2)
        for index, sample_question in enumerate(sample_questions):
            with columns[index % 2]:
                if st.button(f"💬 {sample_question}", use_container_width=True):
                    question = sample_question

        if question:
            with st.spinner("QueryAgent searching memory..."):
                started_at = time.time()
                result, status_code = api_get(
                    agent_url,
                    api_key,
                    "/query",
                    params={"q": question},
                )
                elapsed = time.time() - started_at
            if status_code == 200 and result:
                st.markdown(
                    f"""<div style="background: rgba(139,92,246,0.05); border: 1px solid rgba(139,92,246,0.15);
                    border-radius: 12px; padding: 20px; margin: 16px 0;">
                    <span style="font-size: 12px; color: #a78bfa;">{elapsed:.1f}s</span>
                    <div style="color: #ddd; line-height: 1.7; margin-top: 8px;">{result.get('answer', '')}</div>
                    </div>""",
                    unsafe_allow_html=True,
                )

    with tab_memories:
        st.markdown("#### Stored Memories")
        data, status_code = api_get(agent_url, api_key, "/memories", show_errors=False)
        if status_code == 401:
            st.info("填入有效 API key 后，才能查看当前用户的记忆库。")
        elif status_code == 200 and data and data.get("memories"):
            for memory in data["memories"]:
                col_card, col_delete = st.columns([10, 1])
                with col_card:
                    render_memory_card(memory)
                with col_delete:
                    if st.button("🗑️", key=f"del_{memory['id']}", help=f"Delete memory #{memory['id']}"):
                        result, delete_status = api_post(agent_url, api_key, "/delete", {"memory_id": memory["id"]})
                        if delete_status == 200 and result and result.get("status") == "deleted":
                            st.toast(f"Deleted memory #{memory['id']}")
                            st.rerun()

            st.markdown("---")
            with st.expander("⚠️ Danger Zone"):
                st.markdown(
                    "<p style='color: #ef4444; font-size: 13px;'>This will permanently delete the "
                    "<strong>current API key's</strong> memories, consolidations, processed file history, "
                    "and inbox files.</p>",
                    unsafe_allow_html=True,
                )
                if st.button("🗑️ Clear Current User", type="primary", use_container_width=True):
                    result, clear_status = api_post(agent_url, api_key, "/clear", {})
                    if clear_status == 200 and result:
                        files_deleted = result.get("files_deleted", 0)
                        message = f"Cleared {result.get('memories_deleted', 0)} memories"
                        if files_deleted:
                            message += f" and {files_deleted} inbox files"
                        st.toast(message)
                        st.rerun()
        else:
            st.info("No memories for this API key yet. Ingest text or upload files to get started.")


if __name__ == "__main__":
    main()
