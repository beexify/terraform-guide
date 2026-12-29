/**
 * Knowledge Atlas Child Site Configuration for Terraform Interactive Guide.
 * Bridges `window.TERRAFORM_CATALOG.getLiveTopics()` (from `data/topics.js`) into `window.KA_SITE`.
 */
(function () {
  var catalog = window.TERRAFORM_CATALOG;
  var liveTopics = catalog && typeof catalog.getLiveTopics === 'function' ? catalog.getLiveTopics() : [];
  var pages = [{ id: 'home', title: '知識總覽', shortTitle: '總覽', path: 'index.html' }].concat(
    liveTopics.map(function (t, idx) {
      var ch = idx + 1;
      return {
        id: t.slug,
        title: '第 ' + ch + ' 章：' + t.title,
        shortTitle: ch + '. ' + (t.shortTitle || t.title),
        path: t.path
      };
    })
  );

  window.KA_SITE = {
    id: 'terraform-guide',
    title: 'Terraform Interactive Guide',
    zhTitle: 'Terraform 基礎設施即程式碼互動圖解',
    accent: 'blue',
    repoUrl: 'https://github.com/beexify/terraform-guide',
    navMode: 'dropdown',
    showPager: true,
    pages: pages
  };
})();
