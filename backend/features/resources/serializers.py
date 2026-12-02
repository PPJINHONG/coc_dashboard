from rest_framework import serializers

from reporting.serializers import RowSerializer, month_field

from .models import InfrastructureResource, ResourceOption


class ResourceOptionSerializer(serializers.ModelSerializer):
    kind = serializers.ChoiceField(choices=[ResourceOption.Kind.SERVICE])

    class Meta:
        model = ResourceOption
        fields = ('kind', 'value')


class ResourceSerializer(RowSerializer):
    retired_fields = ('zone_name', 'storage_rack_count', 'environment_name')
    month = month_field()

    def validate_service(self, value):
        if not ResourceOption.objects.filter(
            kind=ResourceOption.Kind.SERVICE, value=value,
        ).exists():
            raise serializers.ValidationError('등록된 서비스를 선택하세요.')
        return value

    class Meta(RowSerializer.Meta):
        model = InfrastructureResource
        fields = ['id', 'month', 'region', 'service', 'host_count', 'vm_count', 'compute_rack_count', 'storage_count', 'remarks', 'updated_at']
        read_only_fields = ['updated_at']
