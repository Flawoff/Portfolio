import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  "https://fqbcirowkbwrcfhniglt.supabase.co",
  "sb_publishable_SmkkV6OvmgjUzUcERnwfjw_73XgerXE",
);
const $ = (selector) => document.querySelector(selector);
const authForm = $("#comment-auth-form");
const usernameInput = $("#comment-username");
const passwordInput = $("#comment-password");
const commentForm = $("#comment-form");
const commentText = $("#comment-text");
const commentsList = $("#comments-list");
const generalTopicButton = $("#comment-general-topic");
const generalTopicStatus = $("#comment-general-status");
const generalTopicActions = $("#comment-general-actions");
const topicList = $("#comment-topic-list");
const categoryCreateToggle = $("#comment-category-toggle");
const categoryForm = $("#comment-category-form");
const categoryNameInput = $("#comment-category-name");
const categoryCreateButton = $("#comment-category-create");
const categoryStatus = $("#comment-category-status");
const commentStatus = $("#comment-status");
const replyContext = $("#comment-reply-context");
const cancelReplyButton = $("#comment-cancel-reply");
const postCommentButton = $("#post-comment-button");
const tagDialog = $("#comment-tag-dialog");
const tagDialogTitle = $("#comment-tag-dialog-title");
const tagDialogDescription = $("#comment-tag-dialog-description");
const tagOptions = $("#comment-tag-options");
const tagSectionLabel = $("#comment-tag-section-label");
const tagCreateRow = $("#comment-tag-create-row");
const newTagInput = $("#comment-new-tag");
const newTagColorHost = $("#comment-new-tag-color");
const tagDialogStatus = $("#comment-tag-status");
const saveTagButton = $("#comment-tag-save");
const createTagButton = $("#comment-tag-create");
const ownerBadgeManageButton = $("#comment-owner-badge-manage");
const ownerBadgeEditor = $("#comment-owner-badge-editor");
const ownerBadgeNameInput = $("#comment-owner-badge-name");
const ownerBadgeColorHost = $("#comment-owner-badge-color");
const ownerBadgeSaveButton = $("#comment-owner-badge-save");
const ownerManageTagsButton = $("#comment-owner-manage-tags");
const cancelTagButton = $("#comment-tag-cancel");
const sessionBox = $("#comment-session");
const sessionName = $("#comment-session-name");
const ownerTools = $("#comment-owner-tools");
const resetForm = $("#comment-reset-form");
const tagUserForm = $("#comment-tag-user-form");
const tagUserSearch = $("#comment-tag-user-search");
const tagUserSelect = $("#comment-tag-user-select");
const tagUsersRefreshButton = $("#comment-tag-users-refresh");
const tagUserStatus = $("#comment-tag-user-status");
let currentUser = null;
let currentUsername = "";
let isOwner = false;
let ownerBadgeSettings = null;
let replyToId = null;
let commentsHaveLoaded = false;
const knownCommentIds = new Set();
const animatingCommentIds = new Set();
let availableCommentCategories = [];
let currentCategoryId = null;
let categoriesLoaded = false;
let categoryCooldownTimer = null;
let messageCooldownTimer = null;
let messageCooldownUntil = 0;
let commentLoadRequest = 0;
let availableCommentTags = [];
let registeredTagUsers = [];
let editingTagUserId = null;
let editingTagUsername = "";

function setStatus(message) {
  commentStatus.textContent = message;
}

function updateCommentFormVisibility() {
  const selectedTopic = availableCommentCategories.find(
    (category) => category.id === currentCategoryId,
  );
  commentForm.hidden =
    !currentUser || !currentCategoryId || Boolean(selectedTopic?.is_closed);
}

function addTopicAction(container, label, action, className = "") {
  const button = document.createElement("button");
  button.className = `chip comment-topic-action ${className}`.trim();
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  container.append(button);
}

function renderTopicActions(container, category) {
  container.replaceChildren();
  if (!currentUser) return;

  const isGeneral = category.name.toLowerCase() === "general";
  const canManage =
    isOwner || category.created_by === currentUser.id;
  if (!category.is_closed && canManage && !isGeneral) {
    addTopicAction(container, "Close", () =>
      setTopicClosed(category, true),
    );
  }
  if (category.is_closed && isOwner) {
    addTopicAction(container, "Reopen", () =>
      setTopicClosed(category, false),
    );
  }
  if (!isGeneral && canManage) {
    addTopicAction(
      container,
      "Delete",
      () => deleteTopic(category),
      "comment-topic-action-delete",
    );
  }
}

function renderTopicChoices() {
  const generalTopic = availableCommentCategories.find(
    (category) => category.name.toLowerCase() === "general",
  );
  generalTopicButton.disabled = !generalTopic;
  generalTopicButton.dataset.topicId = generalTopic?.id || "";
  generalTopicButton.classList.toggle(
    "is-selected",
    generalTopic?.id === currentCategoryId,
  );
  generalTopicButton.setAttribute(
    "aria-pressed",
    String(generalTopic?.id === currentCategoryId),
  );
  generalTopicStatus.textContent = generalTopic?.is_closed
    ? "Closed - messages are read-only"
    : "Always open - a place for any topic";
  generalTopicButton.classList.toggle(
    "is-closed",
    Boolean(generalTopic?.is_closed),
  );
  generalTopicActions.replaceChildren();
  if (generalTopic) renderTopicActions(generalTopicActions, generalTopic);

  topicList.replaceChildren();
  availableCommentCategories
    .filter((category) => category.name.toLowerCase() !== "general")
    .forEach((category) => {
      const card = document.createElement("article");
      card.className = "comment-topic-card-shell";
      const button = document.createElement("button");
      button.className = "comment-topic-card";
      button.type = "button";
      button.dataset.topicId = category.id;
      button.setAttribute(
        "aria-pressed",
        String(category.id === currentCategoryId),
      );
      if (category.id === currentCategoryId) {
        button.classList.add("is-selected");
      }
      if (category.is_closed) button.classList.add("is-closed");

      const title = document.createElement("strong");
      title.className = "comment-topic-card-title";
      title.textContent = category.name;
      const description = document.createElement("span");
      description.className = "comment-topic-card-description";
      description.textContent = category.is_closed
        ? "Closed - messages are read-only"
        : category.id === currentCategoryId
          ? "Selected topic"
          : "Join the conversation";
      button.append(title, description);
      button.addEventListener("click", () => selectTopic(category.id));
      card.append(button);
      const actions = document.createElement("div");
      actions.className = "comment-topic-actions";
      renderTopicActions(actions, category);
      card.append(actions);
      topicList.append(card);
    });

  if (!availableCommentCategories.length) {
    const empty = document.createElement("p");
    empty.className = "comment-topic-empty";
    empty.textContent = "No topics yet. Create the first one.";
    topicList.append(empty);
  }
}

function clearReply() {
  replyToId = null;
  replyContext.hidden = true;
  replyContext.textContent = "";
  cancelReplyButton.hidden = true;
  const remaining = Math.ceil((messageCooldownUntil - Date.now()) / 1000);
  postCommentButton.textContent =
    remaining > 0 ? `Wait ${remaining}s` : "Post comment";
}

function openTagDialog(userId, username, selectedTagIds = []) {
  if (!isOwner) return;

  ownerBadgeEditor.hidden = true;
  tagSectionLabel.hidden = false;
  tagOptions.hidden = false;
  tagCreateRow.hidden = false;
  saveTagButton.hidden = false;
  tagDialogDescription.textContent =
    "Changes apply to this user across all of their comments.";
  editingTagUserId = userId;
  editingTagUsername = username;
  tagDialogTitle.textContent = `Tags for ${username}`;
  tagDialogStatus.textContent = "";
  newTagInput.value = "";
  newTagColorEditor.setValue(DEFAULT_COMMENT_TAG_COLOR);
  renderTagOptions(selectedTagIds);
  tagDialog.showModal();
}

async function openOwnerBadgeDialog() {
  if (!isOwner) return;

  const { data: settings, error } = await supabase
    .from("comment_role_badges")
    .select("label, color")
    .eq("role", "owner")
    .single();
  if (error) {
    setStatus(`Could not load Owner badge settings: ${error.message}`);
    return;
  }

  ownerBadgeSettings = settings;
  ownerBadgeEditor.hidden = false;
  tagSectionLabel.hidden = true;
  tagOptions.hidden = true;
  tagCreateRow.hidden = true;
  saveTagButton.hidden = true;
  tagDialogTitle.textContent = "Edit Owner badge";
  tagDialogDescription.textContent =
    "This changes the public badge label and color, not permissions. Use Manage my custom tags below to assign regular tags to your account.";
  tagDialogStatus.textContent = "";
  ownerBadgeNameInput.value = settings.label;
  ownerBadgeColorEditor.setValue(settings.color);
  tagDialog.showModal();
}

async function openOwnTagDialog() {
  if (!isOwner || !currentUser) {
    tagDialogStatus.textContent = "Sign in as the site owner to manage your tags.";
    return;
  }

  ownerManageTagsButton.disabled = true;
  const { data: tags, error: tagsError } = await supabase
    .from("comment_tags")
    .select("id, label, color")
    .order("label");
  if (tagsError) {
    ownerManageTagsButton.disabled = false;
    tagDialogStatus.textContent = `Could not load tags: ${tagsError.message}`;
    return;
  }

  const { data: userTags, error: userTagsError } = await supabase
    .from("comment_user_tags")
    .select("tag_id")
    .eq("user_id", currentUser.id);
  if (userTagsError) {
    ownerManageTagsButton.disabled = false;
    tagDialogStatus.textContent =
      `Could not load your assigned tags: ${userTagsError.message}`;
    return;
  }

  ownerManageTagsButton.disabled = false;
  availableCommentTags = tags;
  tagDialog.close();
  openTagDialog(
    currentUser.id,
    currentUsername,
    userTags.map((tag) => tag.tag_id),
  );
}

function selectedTagIds() {
  return [...tagOptions.querySelectorAll("input[type=checkbox]:checked")].map(
    (checkbox) => checkbox.value,
  );
}

function renderTagOptions(selectedIds = []) {
  const selectedTagSet = new Set(selectedIds);
  tagOptions.replaceChildren();
  if (!availableCommentTags.length) {
    const empty = document.createElement("p");
    empty.className = "comment-tag-empty";
    empty.textContent = "No custom tags yet. Create one below.";
    tagOptions.append(empty);
    return;
  }

  availableCommentTags.forEach((tag) => {
    const row = document.createElement("div");
    row.className = "comment-tag-option";
    const main = document.createElement("div");
    main.className = "comment-tag-option-main";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = tag.id;
    checkbox.checked = selectedTagSet.has(tag.id);
    checkbox.addEventListener("change", () => {
      if (selectedTagIds().length > 3) {
        checkbox.checked = false;
        tagDialogStatus.textContent = "A user can have at most 3 tags.";
      } else {
        tagDialogStatus.textContent = "";
      }
    });
    const name = document.createElement("span");
    name.textContent = tag.label;
    label.append(checkbox, name);

    const nameEditor = document.createElement("div");
    nameEditor.className = "comment-tag-name-editor";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = tag.label;
    nameInput.maxLength = 24;
    nameInput.setAttribute("aria-label", `New name for ${tag.label}`);
    const renameButton = document.createElement("button");
    renameButton.className = "comment-tag-rename";
    renameButton.type = "button";
    renameButton.textContent = "Rename";
    renameButton.addEventListener("click", async () => {
      if (!isOwner) {
        tagDialogStatus.textContent = "Only the site owner can rename tags.";
        return;
      }

      const newLabel = nameInput.value.trim();
      if (newLabel.length < 1 || newLabel.length > 24) {
        tagDialogStatus.textContent = "Tag names must be 1–24 characters.";
        return;
      }
      if (newLabel === tag.label) {
        tagDialogStatus.textContent = "The tag name has not changed.";
        return;
      }

      renameButton.disabled = true;
      const { data: updatedTag, error } = await supabase
        .from("comment_tags")
        .update({ label: newLabel })
        .eq("id", tag.id)
        .select("id")
        .maybeSingle();
      renameButton.disabled = false;
      if (error) {
        tagDialogStatus.textContent =
          error.code === "23505"
            ? "A tag with this name already exists."
            : `Could not rename tag: ${error.message}`;
        return;
      }
      if (!updatedTag) {
        tagDialogStatus.textContent =
          "The tag was not renamed. Check that you are signed in as an Owner.";
        return;
      }

      tag.label = newLabel;
      name.textContent = newLabel;
      nameInput.value = newLabel;
      nameInput.setAttribute("aria-label", `New name for ${newLabel}`);
      tagDialogStatus.textContent = `Renamed tag to "${newLabel}".`;
      await loadComments();
    });
    nameEditor.append(nameInput, renameButton);

    const deleteButton = document.createElement("button");
    deleteButton.className = "comment-tag-row-delete";
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => deleteCommentTag(tag));
    main.append(label, deleteButton);
    const colorEditor = createTagColorEditor(
      tag.color || DEFAULT_COMMENT_TAG_COLOR,
    );
    colorEditor.element.setAttribute("aria-label", `Color for ${tag.label}`);
    const colorRow = document.createElement("div");
    colorRow.className = "comment-tag-color-row";
    const saveColorButton = document.createElement("button");
    saveColorButton.className = "comment-tag-color-save";
    saveColorButton.type = "button";
    saveColorButton.textContent = "Save color";
    saveColorButton.addEventListener("click", () =>
      saveCommentTagColor(tag, colorEditor, saveColorButton),
    );
    colorRow.append(colorEditor.element, saveColorButton);
    row.append(main, nameEditor, colorRow);
    tagOptions.append(row);
  });
}

const DEFAULT_COMMENT_TAG_COLOR = "#4AA3DF";

function createTagColorEditor(initialColor, container = null) {
  const element = container || document.createElement("div");
  element.classList.add("comment-tag-color-editor");
  element.replaceChildren();

  const picker = document.createElement("input");
  picker.type = "color";
  picker.setAttribute("aria-label", "Choose color");

  const hexInput = document.createElement("input");
  hexInput.type = "text";
  hexInput.maxLength = 7;
  hexInput.placeholder = "#RRGGBB";
  hexInput.spellcheck = false;
  hexInput.setAttribute("aria-label", "HEX color");

  const channelInputs = ["Red", "Green", "Blue"].map((channel) => {
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "255";
    input.step = "1";
    input.placeholder = channel[0];
    input.title = `${channel} channel (0–255)`;
    input.setAttribute("aria-label", `${channel} RGB channel`);
    return input;
  });
  element.append(picker, hexInput, ...channelInputs);

  const setValue = (color) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    const normalized = color.toUpperCase();
    picker.value = normalized;
    hexInput.value = normalized;
    channelInputs.forEach((input, index) => {
      input.value = String(
        Number.parseInt(normalized.slice(1 + index * 2, 3 + index * 2), 16),
      );
    });
  };
  const getValue = () =>
    /^#[0-9a-f]{6}$/i.test(hexInput.value)
      ? hexInput.value.toUpperCase()
      : null;
  const updateFromRgb = () => {
    const channels = channelInputs.map((input) =>
      input.value === "" ? Number.NaN : Number(input.value),
    );
    if (
      channels.some(
        (channel) =>
          !Number.isInteger(channel) || channel < 0 || channel > 255,
      )
    ) {
      return;
    }
    setValue(
      `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`,
    );
  };

  picker.addEventListener("input", () => setValue(picker.value));
  hexInput.addEventListener("input", () => {
    if (/^#[0-9a-f]{6}$/i.test(hexInput.value)) setValue(hexInput.value);
  });
  channelInputs.forEach((input) =>
    input.addEventListener("input", updateFromRgb),
  );
  setValue(initialColor);
  return { element, getValue, setValue };
}

function getTagTextColor(color) {
  const channels = [1, 3, 5].map((offset) =>
    Number.parseInt(color.slice(offset, offset + 2), 16) / 255,
  );
  const luminance = channels
    .map((channel) =>
      channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4,
    )
    .reduce(
      (sum, channel, index) =>
        sum + channel * [0.2126, 0.7152, 0.0722][index],
      0,
    );
  return luminance > 0.179 ? "#111111" : "#ffffff";
}

async function saveCommentTagColor(tag, colorEditor, saveButton) {
  if (!isOwner) {
    tagDialogStatus.textContent = "Only the site owner can change tag colors.";
    return;
  }

  const color = colorEditor.getValue();
  if (!color) {
    tagDialogStatus.textContent =
      `Enter a valid HEX color for "${tag.label}" or set its RGB channels from 0 to 255.`;
    return;
  }
  if (color === (tag.color || DEFAULT_COMMENT_TAG_COLOR).toUpperCase()) {
    tagDialogStatus.textContent = `No color change for "${tag.label}".`;
    return;
  }

  saveButton.disabled = true;
  const { data: updatedTag, error } = await supabase
    .from("comment_tags")
    .update({ color })
    .eq("id", tag.id)
    .select("id")
    .maybeSingle();
  saveButton.disabled = false;
  if (error) {
    tagDialogStatus.textContent =
      `Could not save the color for "${tag.label}": ${error.message}`;
    return;
  }
  if (!updatedTag) {
    tagDialogStatus.textContent =
      `No color was saved for "${tag.label}". Check your Owner access.`;
    return;
  }

  tag.color = color;
  const availableTag = availableCommentTags.find(
    (candidate) => candidate.id === tag.id,
  );
  if (availableTag) availableTag.color = color;
  tagDialogStatus.textContent = `Color saved for "${tag.label}".`;
  await loadComments();
}

const newTagColorEditor = createTagColorEditor(
  DEFAULT_COMMENT_TAG_COLOR,
  newTagColorHost,
);
const ownerBadgeColorEditor = createTagColorEditor(
  DEFAULT_COMMENT_TAG_COLOR,
  ownerBadgeColorHost,
);

function renderTagUserOptions() {
  const selectedUserId = tagUserSelect.value;
  const query = tagUserSearch.value.trim().toLowerCase();
  const matchingUsers = registeredTagUsers.filter((user) =>
    user.username.includes(query),
  );
  tagUserSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a registered account";
  placeholder.disabled = true;
  placeholder.selected = true;
  tagUserSelect.append(placeholder);

  matchingUsers.forEach((user) => {
    const option = document.createElement("option");
    option.value = user.id;
    option.textContent = user.username;
    tagUserSelect.append(option);
  });

  if (!matchingUsers.length) {
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = registeredTagUsers.length
      ? "No matching accounts"
      : "No registered accounts found";
    empty.disabled = true;
    tagUserSelect.append(empty);
  } else if (matchingUsers.some((user) => user.id === selectedUserId)) {
    tagUserSelect.value = selectedUserId;
  }
}

async function loadRegisteredTagUsers() {
  if (!isOwner) return;

  tagUsersRefreshButton.disabled = true;
  tagUserSelect.disabled = true;
  tagUserStatus.textContent = "Loading registered accounts…";

  const pageSize = 500;
  const users = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, username")
      .order("username")
      .range(from, from + pageSize - 1);
    if (error) {
      tagUsersRefreshButton.disabled = false;
      tagUserSelect.disabled = false;
      tagUserStatus.textContent =
        `Could not load registered accounts: ${error.message}`;
      return;
    }

    users.push(...data);
    if (data.length < pageSize) break;
  }

  registeredTagUsers = users;
  renderTagUserOptions();
  tagUsersRefreshButton.disabled = false;
  tagUserSelect.disabled = false;
  tagUserStatus.textContent = `Loaded ${users.length} registered account${
    users.length === 1 ? "" : "s"
  }.`;
}

async function deleteCommentTag(tag) {
  if (!isOwner) {
    tagDialogStatus.textContent = "Only the site owner can delete tags.";
    return;
  }
  if (
    !window.confirm(
      `Delete "${tag.label}"? It will be removed from every user's comments.`,
    )
  ) {
    return;
  }

  const { error } = await supabase
    .from("comment_tags")
    .delete()
    .eq("id", tag.id);
  if (error) {
    tagDialogStatus.textContent = `Could not delete tag: ${error.message}`;
    return;
  }

  availableCommentTags = availableCommentTags.filter(
    (availableTag) => availableTag.id !== tag.id,
  );
  renderTagOptions(selectedTagIds().filter((id) => id !== tag.id));
  tagDialogStatus.textContent =
    `"${tag.label}" was removed from every user's comments.`;
  await loadComments();
}

async function getFunctionErrorMessage(error) {
  const response = error.context;
  if (response instanceof Response) {
    let responseText = "";
    try {
      responseText = await response.clone().text();
    } catch (parseError) {
      console.error("Could not read the Edge Function response:", parseError);
    }

    if (responseText) {
      try {
        const body = JSON.parse(responseText);
        const message = body.error || body.message || body.msg;
        if (typeof message === "string") {
          return `HTTP ${response.status}: ${message}`;
        }
      } catch {
        return `HTTP ${response.status}: ${responseText.slice(0, 240)}`;
      }
    }
    return `HTTP ${response.status}: ${error.message}`;
  }
  return error.message;
}

function loginEmail(username) {
  return `${username.toLowerCase()}@username-login.invalid`;
}

function clearComments(message) {
  commentsList.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "card comments-empty";
  empty.textContent = message;
  commentsList.append(empty);
}

function updateCategoryCreateCooldown() {
  if (categoryCooldownTimer !== null) {
    window.clearInterval(categoryCooldownTimer);
    categoryCooldownTimer = null;
  }
  categoryCreateToggle.disabled = !currentUser;
  if (!currentUser) {
    categoryCreateButton.disabled = true;
    categoryCreateButton.textContent = "Sign in to create";
    return;
  }

  const lastCreatedAt = availableCommentCategories
    .filter((category) => category.created_by === currentUser.id)
    .reduce(
      (latest, category) =>
        Math.max(latest, new Date(category.created_at).getTime()),
      0,
    );
  const cooldownEndsAt = lastCreatedAt + 5 * 60 * 1000;
  const updateButton = () => {
    const remaining = Math.max(
      0,
      Math.ceil((cooldownEndsAt - Date.now()) / 1000),
    );
    categoryCreateButton.disabled = remaining > 0;
    categoryCreateButton.textContent =
      remaining > 0
        ? `Available in ${Math.floor(remaining / 60)}:${String(
            remaining % 60,
          ).padStart(2, "0")}`
        : "Create topic";
    if (remaining === 0 && categoryCooldownTimer !== null) {
      window.clearInterval(categoryCooldownTimer);
      categoryCooldownTimer = null;
    }
  };

  updateButton();
  if (cooldownEndsAt > Date.now()) {
    categoryCooldownTimer = window.setInterval(updateButton, 1000);
  }
}

async function loadCategories(force = false) {
  if (categoriesLoaded && !force) {
    updateCategoryCreateCooldown();
    return true;
  }

  const { data: categories, error } = await supabase
    .from("comment_categories")
    .select("id, name, created_by, created_at, is_closed")
    .order("name");
  if (error) {
    categoriesLoaded = false;
    updateCategoryCreateCooldown();
    setStatus(`Could not load forum categories: ${error.message}`);
    return false;
  }
  if (!categories.length) {
    categoriesLoaded = false;
    availableCommentCategories = [];
    currentCategoryId = null;
    renderTopicChoices();
    updateCommentFormVisibility();
    updateCategoryCreateCooldown();
    clearComments("Create a topic to start a discussion.");
    setStatus("Create a topic to unlock the chat.");
    return false;
  }

  availableCommentCategories = categories;
  if (!categories.some((category) => category.id === currentCategoryId))
    currentCategoryId = null;
  renderTopicChoices();
  updateCommentFormVisibility();
  categoriesLoaded = true;
  updateCategoryCreateCooldown();
  return true;
}

async function selectTopic(categoryId) {
  if (!categoryId || categoryId === currentCategoryId) return;
  currentCategoryId = categoryId;
  renderTopicChoices();
  updateCommentFormVisibility();
  clearReply();
  categoryStatus.textContent = "";
  await loadComments({ animateNew: false });
}

async function setTopicClosed(category, shouldClose) {
  const { error } = await supabase.rpc("set_comment_category_closed", {
    target_category_id: category.id,
    should_close: shouldClose,
  });
  if (error) {
    setStatus(`Could not ${shouldClose ? "close" : "reopen"} this topic: ${error.message}`);
    return;
  }

  categoriesLoaded = false;
  if (!(await loadCategories(true))) return;
  if (currentCategoryId === category.id) {
    await loadComments({ animateNew: false });
  }
  setStatus(
    shouldClose
      ? `"${category.name}" is closed. Existing messages remain readable.`
      : `"${category.name}" is open again.`,
  );
}

async function deleteTopic(category) {
  if (
    !window.confirm(
      `Permanently delete "${category.name}" and all its messages? This cannot be undone.`,
    )
  ) {
    return;
  }

  const { error } = await supabase.rpc("delete_comment_category", {
    target_category_id: category.id,
  });
  if (error) {
    setStatus(`Could not delete this topic: ${error.message}`);
    return;
  }

  if (currentCategoryId === category.id) {
    currentCategoryId = null;
    clearReply();
  }
  categoriesLoaded = false;
  if (!(await loadCategories(true))) return;
  if (currentCategoryId) {
    await loadComments({ animateNew: false });
  } else {
    clearComments("Choose a topic or create one to unlock the chat.");
  }
  setStatus(`"${category.name}" and all its messages were permanently deleted.`);
}

function startMessageCooldown() {
  startMessageCooldownUntil(Date.now() + 3000);
}

function startMessageCooldownUntil(cooldownEndsAt) {
  if (messageCooldownTimer !== null) {
    window.clearInterval(messageCooldownTimer);
  }
  messageCooldownUntil = cooldownEndsAt;
  const updateButton = () => {
    const remaining = Math.max(
      0,
      Math.ceil((messageCooldownUntil - Date.now()) / 1000),
    );
    postCommentButton.disabled = remaining > 0;
    postCommentButton.textContent =
      remaining > 0
        ? `Wait ${remaining}s`
        : replyToId
          ? "Send reply"
          : "Post comment";
    if (remaining === 0 && messageCooldownTimer !== null) {
      window.clearInterval(messageCooldownTimer);
      messageCooldownTimer = null;
    }
  };
  updateButton();
  if (messageCooldownUntil > Date.now()) {
    messageCooldownTimer = window.setInterval(updateButton, 250);
  }
}

async function restoreMessageCooldown() {
  if (!currentUser) return;
  const { data: cooldown, error } = await supabase
    .rpc("get_comment_message_cooldown")
    .maybeSingle();
  if (error) {
    setStatus(`Could not check the message cooldown: ${error.message}`);
    return;
  }
  if (!cooldown) return;

  const cooldownEndsAt = new Date(cooldown.next_message_at).getTime();
  if (cooldownEndsAt > Date.now()) {
    startMessageCooldownUntil(cooldownEndsAt);
  }
}

async function loadComments({ animateNew = true } = {}) {
  const loadRequest = ++commentLoadRequest;
  if (!(await loadCategories())) return;
  const categoryId = currentCategoryId;
  if (!categoryId) {
    updateCommentFormVisibility();
    clearComments("Choose a topic or create one to unlock the chat.");
    setStatus("Choose an existing topic or create one to join the chat.");
    return;
  }
  const selectedTopic = availableCommentCategories.find(
    (category) => category.id === categoryId,
  );

  const { data, error } = await supabase
    .from("comments")
    .select(
      "id, author_id, body, reply_to, created_at, category_id, profiles!comments_author_id_fkey(username)",
    )
    .eq("category_id", categoryId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (loadRequest !== commentLoadRequest) return;
  if (error) {
    clearComments("Comments could not be loaded. Please try again later.");
    setStatus(`Could not load comments: ${error.message}`);
    return;
  }

  if (!data.length) {
    commentsHaveLoaded = true;
    clearComments("No comments yet. Be the first to leave one.");
    if (selectedTopic?.is_closed) {
      setStatus("This topic is closed. Messages are read-only.");
    }
    return;
  }

  const authorIds = [...new Set(data.map((comment) => comment.author_id))];
  const { data: adminRows, error: rolesError } = await supabase.rpc(
    "get_comment_admin_ids",
    { author_ids: authorIds },
  );
  if (loadRequest !== commentLoadRequest) return;
  if (rolesError) {
    clearComments("Comment roles could not be loaded. Please try again later.");
    setStatus(`Could not load comment roles: ${rolesError.message}`);
    return;
  }
  const adminIds = new Set(adminRows.map((admin) => admin.user_id));
  const { data: badgeSettings, error: badgeSettingsError } = await supabase
    .from("comment_role_badges")
    .select("label, color")
    .eq("role", "owner")
    .single();
  if (loadRequest !== commentLoadRequest) return;
  if (badgeSettingsError) {
    clearComments("Comment role badges could not be loaded. Please try again later.");
    setStatus(`Could not load Owner badge settings: ${badgeSettingsError.message}`);
    return;
  }
  ownerBadgeSettings = badgeSettings;

  const { data: tags, error: tagsError } = await supabase
    .from("comment_tags")
    .select("id, label, color")
    .order("label");
  if (loadRequest !== commentLoadRequest) return;
  if (tagsError) {
    clearComments("Comment tags could not be loaded. Please try again later.");
    setStatus(`Could not load comment tags: ${tagsError.message}`);
    return;
  }
  const { data: userTags, error: userTagsError } = await supabase
    .from("comment_user_tags")
    .select("user_id, tag_id")
    .in("user_id", authorIds);
  if (loadRequest !== commentLoadRequest) return;
  if (userTagsError) {
    clearComments("Comment tags could not be loaded. Please try again later.");
    setStatus(`Could not load assigned tags: ${userTagsError.message}`);
    return;
  }

  if (commentsHaveLoaded && animateNew) {
    data.forEach((comment) => {
      if (knownCommentIds.has(comment.id)) return;
      animatingCommentIds.add(comment.id);
      window.setTimeout(() => animatingCommentIds.delete(comment.id), 650);
    });
  }
  data.forEach((comment) => knownCommentIds.add(comment.id));
  commentsHaveLoaded = true;

  availableCommentTags = tags;
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const tagIdsByUserId = new Map();
  userTags.forEach((tag) => {
    const assignedTags = tagIdsByUserId.get(tag.user_id) || [];
    assignedTags.push(tag.tag_id);
    tagIdsByUserId.set(tag.user_id, assignedTags);
  });

  const commentsById = new Map(
    data.map((comment) => [comment.id, { ...comment, replies: [] }]),
  );
  const roots = [];
  data.forEach((comment) => {
    const current = commentsById.get(comment.id);
    const parent = comment.reply_to
      ? commentsById.get(comment.reply_to)
      : null;
    if (parent) {
      parent.replies.push(current);
    } else {
      roots.push(current);
    }
  });

  commentsList.replaceChildren();
  const renderComment = (entry, depth = 0) => {
    const item = document.createElement("article");
    item.className = [
      "card",
      "comment-item",
      depth ? "comment-reply" : "",
      animatingCommentIds.has(entry.id) ? "comment-arrive" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const head = document.createElement("header");
    const identity = document.createElement("div");
    identity.className = "comment-identity";
    const name = document.createElement("strong");
    name.textContent = entry.profiles.username;
    const authorIsOwner = adminIds.has(entry.author_id);
    const assignedTagIds = tagIdsByUserId.get(entry.author_id) || [];
    const assignedTags = assignedTagIds
      .map((tagId) => tagsById.get(tagId))
      .filter(Boolean);
    const badges = authorIsOwner
      ? [
          {
            label: ownerBadgeSettings.label,
            color: ownerBadgeSettings.color,
            className: "owner",
          },
          ...assignedTags.map((tag) => ({
            label: tag.label,
            color: tag.color,
            className: "custom",
          })),
        ]
      : assignedTags.length
        ? assignedTags.map((tag) => ({
            label: tag.label,
            color: tag.color,
            className: "custom",
          }))
        : [{ label: "Guest", className: "guest" }];
    identity.append(name);
    badges.forEach((badge) => {
      const role = isOwner
        ? document.createElement("button")
        : document.createElement("span");
      role.className = `comment-role comment-role-${badge.className}`;
      role.textContent = badge.label;
      if (badge.className === "custom" || badge.className === "owner") {
        role.style.setProperty("--tag-color", badge.color);
        role.style.setProperty(
          "--tag-text-color",
          getTagTextColor(badge.color),
        );
      }
      if (isOwner) {
        role.type = "button";
        role.classList.add("comment-role-edit");
        role.title = badge.className === "owner"
          ? "Edit the Owner badge"
          : "Change this user's tags";
        role.setAttribute(
          "aria-label",
          badge.className === "owner"
            ? "Edit the Owner badge"
            : `Change tags for ${entry.profiles.username}`,
        );
        if (badge.className === "owner") {
          role.addEventListener("click", () => openOwnerBadgeDialog());
        } else {
          role.addEventListener("click", () => {
            openTagDialog(
              entry.author_id,
              entry.profiles.username,
              assignedTagIds,
            );
          });
        }
      }
      identity.append(role);
    });
    const created = new Date(entry.created_at);
    const date = document.createElement("time");
    date.dateTime = entry.created_at;
    date.textContent = Number.isNaN(created.getTime())
      ? ""
      : `${created.toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })} · ${created.toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        })}`;

    head.append(identity, date);
    if (currentUser || isOwner) {
      const actions = document.createElement("div");
      actions.className = "comment-actions";
      if (currentUser && !selectedTopic?.is_closed) {
        const replyButton = document.createElement("button");
        replyButton.className = "chip";
        replyButton.type = "button";
        replyButton.textContent = "Reply";
        replyButton.addEventListener("click", () => {
          replyToId = entry.id;
          replyContext.textContent = `Replying to ${entry.profiles.username}`;
          replyContext.hidden = false;
          cancelReplyButton.hidden = false;
          postCommentButton.textContent = "Send reply";
          commentText.focus();
        });
        actions.append(replyButton);
      }
      if (isOwner) {
        const deleteButton = document.createElement("button");
        deleteButton.className = "chip comment-delete";
        deleteButton.type = "button";
        deleteButton.textContent = "Delete";
        deleteButton.setAttribute(
          "aria-label",
          `Delete comment by ${entry.profiles.username}`,
        );
        deleteButton.addEventListener("click", async () => {
          deleteButton.disabled = true;
          const { error } = await supabase
            .from("comments")
            .delete()
            .eq("id", entry.id);
          if (error) {
            deleteButton.disabled = false;
            setStatus(`Could not delete the comment: ${error.message}`);
            return;
          }
          if (replyToId === entry.id) clearReply();
          setStatus("Comment deleted.");
          await loadComments();
        });
        actions.append(deleteButton);
      }
      head.append(actions);
    }

    const text = document.createElement("p");
    text.textContent = entry.body;
    item.append(head, text);
    if (entry.replies.length) {
      const replies = document.createElement("div");
      replies.className = "comment-replies";
      entry.replies.forEach((reply) => {
        replies.append(renderComment(reply, depth + 1));
      });
      item.append(replies);
    }
    return item;
  };

  roots.forEach((comment) => {
    commentsList.append(renderComment(comment));
  });
  if (selectedTopic?.is_closed) {
    setStatus("This topic is closed. You can read its messages, but cannot post.");
  }
}

cancelReplyButton.addEventListener("click", clearReply);

cancelTagButton.addEventListener("click", () => tagDialog.close());

tagDialog.addEventListener("click", (event) => {
  if (event.target === tagDialog) tagDialog.close();
});

ownerBadgeManageButton.addEventListener("click", () => openOwnerBadgeDialog());

ownerManageTagsButton.addEventListener("click", openOwnTagDialog);

ownerBadgeSaveButton.addEventListener("click", async () => {
  if (!isOwner) {
    tagDialogStatus.textContent = "Only the site owner can edit the Owner badge.";
    return;
  }

  const label = ownerBadgeNameInput.value.trim();
  if (label.length < 1 || label.length > 24) {
    tagDialogStatus.textContent = "Badge names must be 1–24 characters.";
    return;
  }
  const color = ownerBadgeColorEditor.getValue();
  if (!color) {
    tagDialogStatus.textContent = "Enter a valid HEX color or RGB values from 0 to 255.";
    return;
  }

  ownerBadgeSaveButton.disabled = true;
  const { data: updatedBadge, error } = await supabase
    .from("comment_role_badges")
    .update({ label, color })
    .eq("role", "owner")
    .select("role")
    .maybeSingle();
  ownerBadgeSaveButton.disabled = false;
  if (error) {
    tagDialogStatus.textContent =
      `Could not save Owner badge settings: ${error.message}`;
    return;
  }
  if (!updatedBadge) {
    tagDialogStatus.textContent =
      "Owner badge settings were not updated. Check your Owner access.";
    return;
  }

  ownerBadgeSettings = { label, color };
  tagDialog.close();
  setStatus("Owner badge updated.");
  await loadComments();
});

ownerTools.addEventListener("toggle", () => {
  if (ownerTools.open) loadRegisteredTagUsers();
});

tagUserSearch.addEventListener("input", renderTagUserOptions);

tagUsersRefreshButton.addEventListener("click", loadRegisteredTagUsers);

saveTagButton.addEventListener("click", async () => {
  if (!isOwner || !editingTagUserId) {
    tagDialogStatus.textContent = "Only the site owner can manage tags.";
    return;
  }

  const selectedIds = selectedTagIds();
  if (selectedIds.length > 3) {
    tagDialogStatus.textContent = "A user can have at most 3 tags.";
    return;
  }

  saveTagButton.disabled = true;
  const { error } = await supabase.rpc("set_comment_user_tags", {
    target_user_id: editingTagUserId,
    tag_ids: selectedIds,
  });
  saveTagButton.disabled = false;
  if (error) {
    tagDialogStatus.textContent =
      error.code === "23514"
        ? "A user can have at most 3 tags."
        : `Could not save tags: ${error.message}`;
    return;
  }

  tagDialog.close();
  setStatus(`Tags updated for ${editingTagUsername}.`);
  await loadComments();
});

createTagButton.addEventListener("click", async () => {
  if (!isOwner || !editingTagUserId) {
    tagDialogStatus.textContent = "Only the site owner can create tags.";
    return;
  }

  const label = newTagInput.value.trim();
  if (label.length < 1 || label.length > 24) {
    tagDialogStatus.textContent = "Tag names must be 1–24 characters.";
    return;
  }
  const color = newTagColorEditor.getValue();
  if (!color) {
    tagDialogStatus.textContent = "Enter a valid HEX color for the new tag.";
    return;
  }
  const selectedIds = selectedTagIds();
  if (selectedIds.length >= 3) {
    tagDialogStatus.textContent =
      "Remove a tag before creating and assigning another.";
    return;
  }

  createTagButton.disabled = true;
  const { data: tag, error: createError } = await supabase
    .from("comment_tags")
    .insert({ label, color })
    .select("id, label, color")
    .single();
  if (createError) {
    createTagButton.disabled = false;
    tagDialogStatus.textContent =
      createError.code === "23505"
        ? "A tag with this name already exists."
        : `Could not create tag: ${createError.message}`;
    return;
  }

  const nextAvailableTags = [...availableCommentTags, tag];
  nextAvailableTags.sort((left, right) =>
    left.label.localeCompare(right.label),
  );
  availableCommentTags = nextAvailableTags;
  const nextSelectedIds = [...selectedIds, tag.id];
  renderTagOptions(nextSelectedIds);
  const { error: assignError } = await supabase.rpc(
    "set_comment_user_tags",
    {
      target_user_id: editingTagUserId,
      tag_ids: nextSelectedIds,
    },
  );
  createTagButton.disabled = false;
  if (assignError) {
    tagDialogStatus.textContent =
      `Tag created, but could not assign it: ${assignError.message}`;
    await loadComments();
    return;
  }

  tagDialog.close();
  setStatus(`Created "${tag.label}" and assigned it to ${editingTagUsername}.`);
  await loadComments();
});

async function updateSession(user) {
  if (currentUser?.id !== user?.id) {
    clearReply();
    if (messageCooldownTimer !== null) {
      window.clearInterval(messageCooldownTimer);
      messageCooldownTimer = null;
    }
    messageCooldownUntil = 0;
    postCommentButton.disabled = false;
    postCommentButton.textContent = "Post comment";
  }
  currentUser = user;
  currentUsername = "";
  isOwner = false;

  if (!user) {
    authForm.hidden = false;
    sessionBox.hidden = true;
    ownerTools.hidden = true;
    updateCommentFormVisibility();
    await loadComments();
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    authForm.hidden = false;
    sessionBox.hidden = true;
    ownerTools.hidden = true;
    updateCommentFormVisibility();
    setStatus(
      `Could not load your account profile: ${profileError?.message || "profile not found"}`,
    );
    await loadComments();
    return;
  }

  currentUsername = profile.username;
  const { data: admin, error: adminError } = await supabase
    .from("comment_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (adminError) {
    authForm.hidden = true;
    sessionBox.hidden = false;
    sessionName.textContent = currentUsername;
    ownerTools.hidden = true;
    updateCommentFormVisibility();
    setStatus(`Could not check comment permissions: ${adminError.message}`);
    await loadComments();
    return;
  }

  isOwner = Boolean(admin);
  authForm.hidden = true;
  sessionBox.hidden = false;
  ownerTools.hidden = !isOwner;
  sessionName.textContent = currentUsername;
  updateCommentFormVisibility();
  setStatus("");
  await loadComments();
  await restoreMessageCooldown();
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const action = event.submitter?.value;
  const username = usernameInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    setStatus("Use a nickname of 3–24 letters, numbers, or underscores.");
    return;
  }
  if (new TextEncoder().encode(password).length < 10) {
    setStatus("Use a password with at least 10 characters.");
    return;
  }

  setStatus(action === "register" ? "Creating your account…" : "Signing in…");
  if (action === "register") {
    const { error: registrationError } = await supabase.functions.invoke(
      "register-user",
      { body: { username, password } },
    );
    if (registrationError) {
      setStatus(
        `Registration failed: ${await getFunctionErrorMessage(registrationError)}`,
      );
      return;
    }
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: loginEmail(username),
    password,
  });
  if (error) {
    setStatus(
      action === "register"
        ? `Account created, but sign-in failed: ${error.message}`
        : `Sign-in failed: ${error.message}`,
    );
    return;
  }
  passwordInput.value = "";
  setStatus("");
});

$("#comment-signout").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    setStatus(`Could not sign out: ${error.message}`);
    return;
  }
  setStatus("Signed out.");
});

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isOwner) {
    setStatus("Only the site owner can reset passwords.");
    return;
  }

  const username = $("#reset-username").value.trim().toLowerCase();
  const password = $("#reset-password").value;
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    setStatus("Enter a valid account nickname.");
    return;
  }
  if (new TextEncoder().encode(password).length < 10) {
    setStatus("Use a password with at least 10 characters.");
    return;
  }

  const { error } = await supabase.functions.invoke("admin-reset-password", {
    body: { username, password },
  });
  if (error) {
    setStatus(`Password reset failed: ${await getFunctionErrorMessage(error)}`);
    return;
  }
  resetForm.reset();
  setStatus(`Password reset for ${username}.`);
});

tagUserForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isOwner) {
    tagUserStatus.textContent = "Only the site owner can manage tags.";
    return;
  }

  const profile = registeredTagUsers.find(
    (user) => user.id === tagUserSelect.value,
  );
  if (!profile) {
    tagUserStatus.textContent = "Select a registered account first.";
    return;
  }

  const submitButton = tagUserForm.querySelector("button[type=submit]");
  submitButton.disabled = true;
  tagUserStatus.textContent = `Loading tags for ${profile.username}…`;

  const { data: tags, error: tagsError } = await supabase
    .from("comment_tags")
    .select("id, label, color")
    .order("label");
  if (tagsError) {
    submitButton.disabled = false;
    tagUserStatus.textContent = `Could not load tags: ${tagsError.message}`;
    return;
  }
  availableCommentTags = tags;

  const { data: userTags, error: userTagsError } = await supabase
    .from("comment_user_tags")
    .select("tag_id")
    .eq("user_id", profile.id);
  if (userTagsError) {
    submitButton.disabled = false;
    tagUserStatus.textContent = `Could not load assigned tags: ${userTagsError.message}`;
    return;
  }

  submitButton.disabled = false;
  tagUserStatus.textContent = "";
  openTagDialog(
    profile.id,
    profile.username,
    userTags.map((tag) => tag.tag_id),
  );
});

categoryCreateToggle.addEventListener("click", () => {
  if (!currentUser) {
    categoryStatus.textContent = "Sign in before creating a topic.";
    return;
  }
  categoryForm.hidden = !categoryForm.hidden;
  categoryCreateToggle.textContent = categoryForm.hidden
    ? "Create topic"
    : "Cancel";
  categoryStatus.textContent = "";
  if (!categoryForm.hidden) categoryNameInput.focus();
});

categoryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) {
    categoryStatus.textContent = "Sign in before creating a topic.";
    return;
  }
  const name = categoryNameInput.value.trim();
  if (!name || name.length > 32) {
    categoryStatus.textContent = "Topic names must be 1–32 characters.";
    return;
  }

  categoryCreateButton.disabled = true;
  categoryCreateButton.textContent = "Creating…";
  categoryStatus.textContent = "";
  const { data: createdCategory, error } = await supabase
    .rpc("create_comment_category", { category_name: name })
    .single();
  if (error || !createdCategory) {
    categoryStatus.textContent = `Could not create topic: ${
      error?.message || "The server returned no category."
    }`;
    await loadCategories(true);
    return;
  }

  categoriesLoaded = false;
  currentCategoryId = createdCategory.category_id;
  categoryNameInput.value = "";
  categoryForm.hidden = true;
  categoryCreateToggle.textContent = "Create topic";
  if (!(await loadCategories(true))) return;
  categoryStatus.textContent = `Created "${createdCategory.created_name}".`;
  setStatus("Topic created. You can start the discussion.");
  await loadComments({ animateNew: false });
});

generalTopicButton.addEventListener("click", () =>
  selectTopic(generalTopicButton.dataset.topicId),
);

commentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) {
    setStatus("Sign in before posting a comment.");
    return;
  }
  if (Date.now() < messageCooldownUntil) {
    setStatus(
      `Please wait ${Math.ceil((messageCooldownUntil - Date.now()) / 1000)} seconds before posting again.`,
    );
    return;
  }
  if (!currentCategoryId) {
    setStatus("Choose a discussion topic before posting.");
    return;
  }
  const selectedTopic = availableCommentCategories.find(
    (category) => category.id === currentCategoryId,
  );
  if (!selectedTopic) {
    setStatus("The selected topic is unavailable. Choose another topic.");
    return;
  }
  if (selectedTopic.is_closed) {
    setStatus("This topic is closed. You can read its messages, but cannot post.");
    return;
  }
  const body = commentText.value.trim();
  if (!body) {
    setStatus("Write a comment before posting.");
    return;
  }
  if (body.length > 500) {
    setStatus("Comments can be up to 500 characters.");
    return;
  }

  const { error } = await supabase
    .from("comments")
    .insert({
      author_id: currentUser.id,
      body,
      reply_to: replyToId,
      category_id: currentCategoryId,
    });
  if (error) {
    if (error.code === "23514") {
      setStatus("This comment contains a blocked term.");
      return;
    }
    setStatus(`Could not post your comment: ${error.message}`);
    return;
  }

  commentText.value = "";
  clearReply();
  startMessageCooldown();
  setStatus("Comment posted.");
  await loadComments();
});

supabase.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => {
    updateSession(session?.user || null).catch((error) => {
      console.error("Could not update the comment account:", error);
      setStatus("Could not load account information. Please reload the page.");
    });
  }, 0);
});

const { data: initialSession, error: sessionError } =
  await supabase.auth.getSession();
if (sessionError) {
  setStatus(`Could not restore your sign-in: ${sessionError.message}`);
} else {
  await updateSession(initialSession.session?.user || null);
}

supabase
  .channel("portfolio-comments")
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comments" },
    () => loadComments(),
  )
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comment_tags" },
    () => loadComments(),
  )
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comment_user_tags" },
    () => loadComments(),
  )
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comment_role_badges" },
    () => loadComments(),
  )
  .on(
    "postgres_changes",
    { event: "*", schema: "public", table: "comment_categories" },
    () => {
      categoriesLoaded = false;
      loadComments();
    },
  )
  .subscribe((status) => {
    if (status === "CHANNEL_ERROR") {
      console.error("Live comment updates are unavailable.");
    }
  });
