/* */
const output = document.querySelector('pre#output');

function scroll() {

    //
    output.scrollTop = output.scrollHeight;
}

/**
 * follow the progress of a job: the server pushes the log lines over a websocket
 * @param {string} key job id
 * @param {HTMLFormElement} form
 */
function follow(key, form) {

    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    let done = false;

    function finish(html) {

        done = true;
        form.classList.remove('busy');
        output.insertAdjacentHTML('beforeend', html);
        setTimeout(scroll, 50);
    }

    socket.addEventListener('open', () => socket.send(JSON.stringify({key})));

    socket.addEventListener('message', (event) => {

        const reply = JSON.parse(event.data);

        if (reply.error) {

            finish(`<div>Error: ${reply.error}.`);
            return;
        }

        if (reply.complete) {

            if (reply.code == 0) {

                setTimeout(function () {

                    const download = document.querySelector('a[download]');
                    const url = new URL(download.href);

                    url.search = Date.now();
                    download.href = url.toString();
                    download.click();
                }, 50);
            }

            finish(`<div>All jobs have completed${reply.code && ' with status code ' + reply.code || ''}.`);
            return;
        }

        output.insertAdjacentHTML('beforeend', reply.message.join(''));
        setTimeout(scroll, 50);
    });

    socket.addEventListener('close', () => {

        if (!done) {

            finish('<div>The connection to the server was lost: reload the page to start again.');
        }
    });
}

document.addEventListener('click', function (e) {

    if (e.target.classList.contains('dropdown-toggle')) {

        e.target.classList.toggle('show');

        const menu = e.target.nextElementSibling;

        if (menu) {

            menu.classList.toggle('show', e.target.classList.contains('show'))
        }
    }

    const shown = document.querySelector('.dropdown-menu.show');

    if (shown && shown.previousElementSibling != e.target) {

        shown.classList.remove('show');

        if (shown.previousElementSibling) {

            shown.previousElementSibling.classList.remove('show')
        }
    }
});

document.forms[0].elements['dimensions'].addEventListener('blur', function (e) {

    if (!this.value.split(/[\s\n]/g).every(entry => {

        if (entry.trim() === '') {

            return true;
        }

        return entry.trim().match(/^\d+x\d+$/i)

    })) {
        this.setCustomValidity("Invalid dimensions");
    } else {
        this.setCustomValidity("");
    }
});

document.forms[0].addEventListener('submit', async e => {

    e.preventDefault();

    const form = e.target;
    const url = form.elements['urls'];

    form.classList.add('busy');
    url.classList.remove('is-invalid');

    try {

        const value = url.value.trim();

        if (value === '') {

            url.classList.add('is-invalid');
            return
        }

        const urls = value.split(/\n/g).map(value => value.trim()).filter(value => {

            if (value.trim() === '') {

                return false;
            }

            if (!['http:', 'https:'].includes(new URL(value, value).protocol)) {

                url.classList.add('is-invalid');
                return false
            }

            return true;
        });

        if (urls.length == 0) {

            url.classList.add('is-invalid')
        }

        if (url.classList.contains('is-invalid')) {

            return
        }

        const payload = {}

        Array.from(form.querySelectorAll('input[type=checkbox]')).forEach(function (el) {

            payload[el.name] = !!form.querySelector('input[name="' + el.name + '"]:checked')
        });

        const response = await fetch(form.action, {

            body: JSON.stringify(Object.assign({
                    urls
                },
                payload,
                {
                    dimensions: [...new Set(form.elements.dimensions.value.split(/\n|\s/g).filter(value => value.trim() !== '').map(value => value.trim()))]
                }
            )),
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        if (response && response.ok) {

            output.parentElement.classList.remove('d-none');
            output.innerHTML = '<div>Preparing ...';

            const {key} = await response.json();

            follow(key, form);
        } else {

            form.classList.remove('busy');
            output.parentElement.classList.remove('d-none');
            output.insertAdjacentHTML('beforeend', `<div>The job could not be created (status ${response.status}).`);
        }

    } catch (error) {

        console.log({error})
        form.classList.remove('busy');
        url.classList.add('is-invalid');
    }
});
