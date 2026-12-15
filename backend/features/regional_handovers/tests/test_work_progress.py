from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from core.roles import apply_role


URL = "/api/operations/regional_handovers/work-progress/"


@pytest.mark.django_db
def test_monthly_document_preserves_format_and_rejects_stale_edits():
    user = get_user_model().objects.create_user(username="progress-user")
    api = APIClient()
    api.force_login(user)
    month = {"month": "2026-11"}
    content = '<ul><li><p data-size="large"><strong>주요 업무</strong></p><ul><li><p data-size="small">상세</p></li></ul></li></ul>'
    initial = api.get(URL, month)
    assert initial.data == {"content_html": "", "version": 0, "can_edit": True}

    saved = api.put(URL, {**month, "version": 0, "content_html": content}, format="json")
    assert saved.status_code == 200, saved.data
    assert saved.data["version"] == 1
    assert api.get(URL, month).data["content_html"] == content
    assert api.get(URL, {"month": "2026-12"}).data["content_html"] == ""

    stale = api.put(URL, {**month, "version": 0, "content_html": "<p>오래된 내용</p>"}, format="json")
    assert stale.status_code == 409
    assert api.get(URL, month).data["content_html"] == content


@pytest.mark.django_db
def test_progress_restricts_markup_list_depth_and_observer_access():
    user = get_user_model().objects.create_user(username="progress-editor")
    api = APIClient()
    api.force_login(user)
    data = {"month": "2026-11", "version": 0}
    deep_list = "<ul><li><p>본문</p>" * 3 + "</li></ul>" * 3
    invalid = api.put(URL, {**data, "content_html": deep_list}, format="json")
    assert invalid.status_code == 400

    content = '<p data-size="invalid" style="font-size: 30px">추진 중</p><script>ignored</script>'
    saved = api.put(URL, {**data, "content_html": content}, format="json")
    assert saved.data["content_html"] == "<p>추진 중</p>"

    apply_role(user, "readonly")
    assert api.get(URL, {"month": data["month"]}).status_code == 403
    assert api.put(URL, {**data, "content_html": ""}, format="json").status_code == 403


@pytest.mark.django_db
def test_saved_table_and_image_appear_in_monthly_report_for_observer(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    users = get_user_model()
    editor = users.objects.create_user(username="media-editor")
    observer = users.objects.create_user(username="media-observer")
    apply_role(observer, "readonly")
    api = APIClient()
    api.force_login(editor)
    viewer = APIClient()
    viewer.force_login(observer)

    month = {"month": "2026-11"}
    stream = BytesIO()
    Image.new("RGB", (4, 4), "blue").save(stream, format="PNG")
    file = SimpleUploadedFile("progress.png", stream.getvalue(), content_type="image/png")
    upload = api.post(f"{URL}images/?month=2026-11", {"file": file}, format="multipart")
    assert upload.status_code == 201, upload.data
    image_url = upload.data["url"]
    assert viewer.get(image_url).status_code == 404

    html = (
        '<table style="width: 70%; height: 240px"><tbody><tr><th><p>업무</p></th></tr>'
        f'</tbody></table><img src="{image_url}" alt="업무 사진">'
    )
    wrong_month = api.put(URL, {"month": "2026-12", "version": 0, "content_html": html}, format="json")
    assert wrong_month.status_code == 400

    saved = api.put(URL, {**month, "version": 0, "content_html": html}, format="json")
    assert saved.status_code == 200, saved.data
    assert saved.data["content_html"] == html
    assert viewer.get(f"{URL}report/", month).data == {"content_html": html}
    assert viewer.get(f"{URL}report/", {"month": "2026-12"}).data == {"content_html": ""}
    response = viewer.get(image_url)
    assert response.status_code == 200
    assert response["Content-Type"] == "image/png"
    response.close()


@pytest.mark.django_db
def test_document_rejects_unmanaged_images_and_filters_table_styles():
    api = APIClient()
    api.force_login(get_user_model().objects.create_user(username="table-editor"))
    data = {"month": "2026-11", "version": 0}
    external = api.put(URL, {**data, "content_html": '<img src="https://example.test/photo.png">'}, format="json")
    assert external.status_code == 400

    html = '<table style="width: 70%; height: 240px; position: fixed"><tbody><tr><td><p>업무</p></td></tr></tbody></table>'
    saved = api.put(URL, {**data, "content_html": html}, format="json")
    assert saved.status_code == 200, saved.data
    assert saved.data["content_html"] == html.replace(' style="width: 70%; height: 240px; position: fixed"', "")
