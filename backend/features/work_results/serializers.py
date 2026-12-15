import re

from rest_framework import serializers

from .models import WorkResult

NOTE_LINE_LENGTH = 26


class WorkResultSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False, min_value=1)

    class Meta:
        model = WorkResult
        fields = ('id', 'country_code', 'category', 'total', 'completed', 'human_error_count', 'human_error_notes', 'notes', 'updated_at')

    def validate(self, attrs):
        if attrs['completed'] > attrs['total']:
            raise serializers.ValidationError('완료 건수는 전체 건수를 초과할 수 없습니다.')
        count = attrs.get('human_error_count', getattr(self.instance, 'human_error_count', None))
        if count is not None and (attrs['category'] != 'incident' or count > attrs['total']):
            raise serializers.ValidationError({'human_error_count': '휴먼에러 건수는 장애 발생 항목에서 전체 건수 이하로 입력하세요.'})
        if attrs.get('human_error_notes') and attrs['category'] != 'incident':
            raise serializers.ValidationError({'human_error_notes': '휴먼에러 비고는 장애 발생 항목에만 입력하세요.'})
        for field in ('notes', 'human_error_notes'):
            if field not in attrs or attrs[field] == getattr(self.instance, field, '').strip():
                continue
            lines = re.split(r'\r\n?|\n', attrs[field])
            if sum(max(1, (len(line) + NOTE_LINE_LENGTH - 1) // NOTE_LINE_LENGTH) for line in lines) > 2:
                raise serializers.ValidationError({field: '비고는 PDF 기준 한 줄 26자, 최대 두 줄까지 입력하세요.'})
        return attrs
