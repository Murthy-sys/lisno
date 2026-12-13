const menu = document.querySelector('#menu')
const narrow = matchMedia('(max-width:850px)')
const setMenu = () => { menu.open = !narrow.matches }
setMenu()
narrow.addEventListener('change', setMenu)

const chapters = [...document.querySelectorAll('section')]
const links = document.querySelectorAll('aside nav a')
function currentChapter() {
  const active = chapters.findLastIndex(section => section.getBoundingClientRect().top <= 100)
  links.forEach((link, i) => {
    if (i === Math.max(0, active)) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  })
}
currentChapter()
addEventListener('scroll', currentChapter, { passive: true })

const field = document.querySelector('#search')
const results = document.querySelector('#results')
const count = document.querySelector('#count')
const index = []
for (const section of chapters) {
  let entry = { target: section, title: section.querySelector('h2').textContent, text: '' }
  index.push(entry)
  for (const node of section.children) {
    if (node.matches('nav')) continue
    if (node.matches('h3')) {
      entry = { target: node, title: node.textContent, text: '' }
      index.push(entry)
    }
    entry.text += ' ' + node.textContent.toLowerCase()
  }
}
function search() {
  const query = field.value.trim().toLowerCase()
  results.replaceChildren()
  count.textContent = ''
  menu.querySelector('nav').hidden = Boolean(query)
  if (!query) return
  for (const item of index.filter(item => item.text.includes(query))) {
    const link = document.createElement('a')
    link.href = '#' + item.target.id
    link.textContent = item.title
    results.append(link)
  }
  count.textContent = results.childElementCount ? results.childElementCount + ' results' : 'No results. Try a role or stage.'
}
document.querySelector('#finder').hidden = false
field.addEventListener('input', search)
field.addEventListener('keydown', event => {
  if (event.key === 'Enter') results.querySelector('a')?.click()
  if (event.key === 'Escape') {
    field.value = ''
    search()
  }
})
document.querySelector('aside').addEventListener('click', event => {
  const link = event.target.closest('a')
  if (!link) return
  const target = document.querySelector(link.hash)
  if (results.contains(link)) {
    const section = target.closest('section')
    for (const details of section.querySelectorAll('details')) {
      if (details.textContent.toLowerCase().includes(field.value.trim().toLowerCase())) details.open = true
    }
  }
  if (narrow.matches) menu.open = false
  target.tabIndex = -1
  target.focus({ preventScroll: true })
})
let collapsed = []
addEventListener('beforeprint', () => {
  collapsed = [...document.querySelectorAll('main details:not([open])')]
  collapsed.forEach(item => { item.open = true })
})
addEventListener('afterprint', () => collapsed.forEach(item => { item.open = false }))
