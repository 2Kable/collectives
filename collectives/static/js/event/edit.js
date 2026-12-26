function makeEditorToolbar(options) {
    toolbar = [
        {
            name: "bold",
            action: EasyMDE.toggleBold,
            className: "fa fa-bold",
            title: "Gras",
        },
        {
            name: "italic",
            action: EasyMDE.toggleItalic,
            className: "fa fa-italic",
            title: "Italique",
        },
        {
            name: "strikethrough",
            action: EasyMDE.toggleStrikethrough,
            className: "fa fa-strikethrough",
            title: "Barré",
        },
        {
            name: "heading",
            action: EasyMDE.toggleHeadingSmaller,
            className: "fa fa-header",
            title: "Titre",
        },
        "|",
        {
            name: "list-ul",
            action: EasyMDE.toggleUnorderedList,
            className: "fa fa-list-ul",
            title: "Liste",
        },
        {
            name: "list-ol",
            action: EasyMDE.toggleOrderedList,
            className: "fa fa-list-ol",
            title: "Liste numérotée",
        },
        {
            name: "table",
            action: EasyMDE.drawTable,
            className: "fa fa-table",
            title: "Tableau",
        },
        "|",
        {
            name: "link",
            action: EasyMDE.drawLink,
            className: "fa fa-link",
            title: "Lien hypertexte",
        },
        {
            name: "image",
            action: EasyMDE.drawImage,
            className: "fa fa-picture-o",
            title: "Image en ligne",
        }
    ]
    toolbar.push(
        "|",
        {
            name: "preview",
            action: EasyMDE.togglePreview,
            className: "fa fa-eye no-disable",
            title: "Aperçu",
        },
        {
            name: "side-by-side",
            action: EasyMDE.toggleSideBySide,
            className: "fa fa-columns no-disable no-mobile",
            title: "Aperçu temps-réel",
        },
        {
            name: "fullscreen",
            action: EasyMDE.toggleFullScreen,
            className: "fa fa-arrows-alt no-disable no-mobile",
            title: "Plein écran",
        },
        "|",
        {
            name: "guide",
            action: "https://docs.framasoft.org/fr/mattermost/help/messaging/formatting-text.html",
            className: "fa fa-question-circle",
            title: "Aide",
        },
        "|",
        {
            name: "nowysiwyg",
            action: function () {
                easymde.toTextArea();
            },
            className: "fa fa-power-off",
            title: "Désactiver Wysiwyg",
        }
    );

    return toolbar;

}

function getEditorOptions(elementId) {
    return {
        element: document.getElementById(elementId),
        blockStyles: { italic: "_" },
        spellChecker: false,
        promptURLs: true,
        status: [],
        sideBySideFullscreen: false
    };
}

function makeEditor(elementId, options = {}) {
    var allOptions = Object.assign({}, getEditorOptions(elementId), options);
    allOptions.toolbar = makeEditorToolbar(allOptions)

    var easymde = new EasyMDE(allOptions);
    easymde.options.promptTexts = { "link": "Adresse du lien", "image": "Adresse de l'image" };
    return easymde;
}
